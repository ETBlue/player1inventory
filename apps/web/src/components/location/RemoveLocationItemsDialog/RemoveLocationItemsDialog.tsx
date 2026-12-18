import { Loader2, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'

export interface RemoveLocationItemsRow {
  id: string
  /** The item's display name (`useDisplayName`). */
  label: string
  /** The on-hand amount at the location as text, or `null` for none. */
  onHand: string | null
  /** The item has a row in a cart of the location. */
  inCart: boolean
}

export interface RemoveLocationItemsDialogProps {
  open: boolean
  /** The location's name, as stored. */
  locationName: string
  /** Items with stock first: the caller sorts them (`sortRemoveRows`). */
  rows: RemoveLocationItemsRow[]
  /** The Save runs. Both buttons are off. */
  isPending?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** Items with stock first, then items in a cart, then the rest; by name. */
export function sortRemoveRows(
  rows: RemoveLocationItemsRow[],
): RemoveLocationItemsRow[] {
  const rank = (row: RemoveLocationItemsRow) =>
    row.onHand !== null ? 0 : row.inCart ? 1 : 2
  return [...rows].sort(
    (a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label),
  )
}

/**
 * The confirm of the location Items tab's Save when the draft removes items
 * (design docs/features/locations/2026-12-18-location-items-tab-design.md,
 * section 5, owner answer Q1; design guide *Patterns › Confirms*). It lists
 * each item with its amount at the location and "in a cart", and says that
 * the history there is deleted too. Confirm saves; Cancel goes back to the
 * draft. It holds no state: the tab opens it and runs the Save.
 */
export function RemoveLocationItemsDialog({
  open,
  locationName,
  rows,
  isPending = false,
  onConfirm,
  onCancel,
}: RemoveLocationItemsDialogProps) {
  const { t } = useTranslation()
  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next && !isPending) onCancel()
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle className="normal-case">
            {t('settings.locations.items.confirm.title', {
              count: rows.length,
              location: locationName,
            })}
          </AlertDialogTitle>
        </AlertDialogHeader>
        <AlertDialogDescription>
          {t('settings.locations.items.confirm.description', {
            location: locationName,
          })}
        </AlertDialogDescription>
        <ul className="max-h-60 overflow-y-auto space-y-1 text-sm">
          {rows.map((row) => (
            <li key={row.id} className="flex flex-wrap gap-x-2">
              <span className="capitalize">{row.label}</span>
              {row.onHand !== null && (
                <span className="text-foreground-muted">
                  {t('settings.locations.items.confirm.onHand', {
                    amount: row.onHand,
                  })}
                </span>
              )}
              {row.inCart && (
                <span className="text-foreground-muted">
                  {t('settings.locations.items.confirm.inCart')}
                </span>
              )}
            </li>
          ))}
        </ul>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={isPending}>
            {t('common.cancel')}
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={isPending}
            onClick={(e) => {
              // The tab closes the dialog when the Save ends
              e.preventDefault()
              onConfirm()
            }}
          >
            {isPending ? (
              <Loader2 className="animate-spin [transform-box:fill-box]" />
            ) : (
              <Trash2 />
            )}
            {t('settings.locations.items.confirm.confirm')}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}
