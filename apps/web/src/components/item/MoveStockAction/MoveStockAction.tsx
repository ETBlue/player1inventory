import { ArrowRightLeft } from 'lucide-react'
import { type ReactNode, useId, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  type MovePlace,
  MoveStockDialog,
  type MoveStockRequest,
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
// It renders nothing when the person may not change the source (a viewer),
// when the source holds nothing, or when no other location may take the
// stock.

export interface MoveStockActionProps {
  item: PantryItem
  /** The place the stock leaves. */
  sourceLocationId: string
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

export function MoveStockAction({
  item,
  sourceLocationId,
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
  const [targetId, setTargetId] = useState<string | null>(null)

  const sourceStock = stocks?.find((s) => s.locationId === sourceLocationId)
  const sourceLocation = locations?.find((l) => l.id === sourceLocationId)

  // Every location the person may change, the source left out, in tree
  // order (a parent, then its children), named by path (design 5.2).
  const targets = useMemo<MovePlace[]>(() => {
    const out: MovePlace[] = []
    const walk = (nodes: readonly LocationTreeNode[]) => {
      for (const node of nodes) {
        const id = node.row.id
        const row = locations?.find((l) => l.id === id)
        if (row && id !== sourceLocationId && canEditLocation(id)) {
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
  }, [tree, locations, stocks, sourceLocationId, canEditLocation, pathOf])

  const daysMode =
    inferExpirationMode({
      ...(item.expirationMode ? { expirationMode: item.expirationMode } : {}),
      ...(item.estimatedDueDays != null
        ? { estimatedDueDays: item.estimatedDueDays }
        : {}),
    }) === 'days from purchase'
  const purchaseDates = useMovePurchaseDates(
    item.id,
    targetId ? [sourceLocationId, targetId] : [sourceLocationId],
    open && daysMode,
  )

  // Until the rows at every location are read, the item's own row tells
  // whether the source holds stock, when it is the source's row (the quick
  // edit passes that row). So the button shows in the first frame and the
  // dialog around it does not grow a moment later (bug 2026-12-31,
  // `docs/features/locations/2026-12-31-bug-quick-edit-move-height-jump.md`).
  // The button stays off until the rows are read: the move needs their
  // `updatedAt`.
  const stocksLoading = stocks === undefined
  const sourceHolds = stocksLoading
    ? item.locationId === sourceLocationId &&
      (item.packedQuantity > 0 || item.unpackedQuantity > 0)
    : holds(sourceStock)

  if (
    !sourceLocation ||
    !sourceHolds ||
    !canEditLocation(sourceLocationId) ||
    targets.length === 0
  ) {
    return null
  }

  const source = sourceStock
    ? {
        locationId: sourceLocationId,
        label: pathOf(sourceLocationId) || sourceLocation.name,
        name: sourceLocation.name,
        stock: sourceStock,
        purchaseDate: purchaseDates.get(sourceLocationId),
      }
    : null
  const shownTargets = targets.map((place) =>
    place.locationId === targetId
      ? { ...place, purchaseDate: purchaseDates.get(place.locationId) }
      : place,
  )

  const handleMove = async (request: MoveStockRequest) => {
    // The button is off until the rows are read, so this does not happen.
    if (!sourceStock) return
    const target = targets.find((p) => p.locationId === request.toLocationId)
    await move.mutateAsync({
      itemId: item.id,
      fromLocationId: sourceLocationId,
      fromBaseUpdatedAt: sourceStock.updatedAt,
      toBaseUpdatedAt: target?.stock?.updatedAt ?? null,
      ...request,
    })
    setOpen(false)
    onMoved?.()
  }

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
          aria-label={t('items.moveStock.buttonLabel', {
            item: displayName(item),
            location: sourceLocation.name,
          })}
          {...(disabled && disabledHint ? { 'aria-describedby': hintId } : {})}
          onClick={() => {
            setTargetId(null)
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
      {open && source && (
        <MoveStockDialog
          item={item}
          source={source}
          targets={shownTargets}
          targetId={targetId}
          onTargetChange={setTargetId}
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
  const sourceLocationId = item.locationId
  if (!sourceLocationId) return undefined
  return (state) => (
    <MoveStockAction
      item={item}
      sourceLocationId={sourceLocationId}
      disabled={state.disabled}
      disabledHint={state.disabledHint}
      onMoved={onMoved}
      className="mt-4"
    />
  )
}
