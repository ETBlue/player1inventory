import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import type { BulkUpdateItemsBatchInput } from '@/db/operations'
import { showSaveError } from '@/lib/saveError'
import { isComposingKey } from '@/lib/submitShortcut'
import type { PantryItem } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useActiveLocationName } from './useActiveLocationName'
import { useActiveLocationRights } from './useActiveLocationRights'
import { useBulkItemEdit } from './useBulkItemEdit'
import { useLocations } from './useLocations'
import { useMarkStockChecked } from './useMarkStockChecked'
import { selectAllState, useSelectMode } from './useSelectMode'
import { useSubLocationView } from './useSubLocationView'

/**
 * Select mode and the bulk edit dialog of one pantry list (bulk edit items,
 * design docs/features/items/2026-12-05-bulk-edit-items-design.md, B3 to B7
 * and B19; plan tasks B.7 and B.8). The Pantry list and the shelf, vendor and
 * recipe detail views all use it, so the four lists follow one rule.
 *
 * `pickable`: every item the list shows as stocked at the active location,
 * BEFORE search and filters (the main rows and the "Inactive here" rows,
 * design B4). Never the search tail: its rows are not stocked here. A pick
 * that a later search or filter hides stays picked (owner answer O3),
 * because it is still in `pickable`.
 *
 * Picks belong to ONE location. When the active location changes (the
 * switcher, or the tab moved after a lost role or a deleted location), or
 * the person may no longer change stock here (`canEditHere` turns false),
 * Select mode ends and the dialog closes, so picks never become edits at
 * another place (main session review M1 of tasks B.7 and B.8). `active` is
 * also `false` while `canEditHere` is false, so the bar never shows then.
 *
 * The list renders `SelectModeBar` while `active` (with `onCancel={cancel}`),
 * and `SelectAllCheckbox {...selectAllProps(shownIds)}` as `ListHeaderRows`'
 * `selectAll` (select-all checkbox design: `shownIds` are the main rows and
 * the "Inactive here" rows after search and filters, never the search tail),
 * passes `selectButtonRef` to its `SelectModeButton`, passes
 * `cardProps(item)` to each main row's `ItemCard`, and renders
 * `BulkEditDialog` while `dialogOpen`, with `pickedItems`, `access` and
 * `onSave`.
 *
 * Esc ends Select mode (bulk edit polish, BP11; owner answer P4). While the
 * mode is on, one `keydown` listener on `document` (bubble phase) ends it on
 * Escape, unless something else used that key first: Radix dialogs and menus
 * call `preventDefault` before they close, and the search field does when
 * its Escape cleared some text. An Escape that ends an IME composition
 * (`isComposing`) is ignored too. After Esc or Cancel the focus goes to the
 * Select toggle (BP12), which stays in row 2.
 */
export function usePantryBulkEdit(pickable: readonly PantryItem[]) {
  const pickableIds = useMemo(() => pickable.map((i) => i.id), [pickable])
  const select = useSelectMode(pickableIds)
  const [dialogOpen, setDialogOpen] = useState(false)
  const { activeLocationId } = useActiveLocation()
  const { canEditHere } = useActiveLocationRights()

  // End Select mode during the render that sees the change (React's "adjust
  // state on a prop change" pattern), so no render shows old picks at the
  // new location.
  const [pickLocationId, setPickLocationId] = useState(activeLocationId)
  if (pickLocationId !== activeLocationId || !canEditHere) {
    if (pickLocationId !== activeLocationId) setPickLocationId(activeLocationId)
    if (select.active) select.end()
    if (dialogOpen) setDialogOpen(false)
  }
  const active = select.active && canEditHere

  const pickedItems = useMemo(() => {
    const picked = new Set(select.pickedIds)
    return pickable.filter((item) => picked.has(item.id))
  }, [pickable, select.pickedIds])

  const { access, save } = useBulkItemEdit(select.pickedIds, {
    enabled: dialogOpen,
  })

  // Mark as checked (sub-locations plan PR W3, task W3.2; design N10): only
  // where a place on screen has the "Not checked" switch on, and only for a
  // person who may change stock here (`participant` or higher; a viewer
  // never gets it). It marks the picked items at every place on screen: the
  // active location, and on the total view its sub-locations too.
  const { placeIds } = useSubLocationView()
  const { data: locations } = useLocations()
  const notCheckedOn = (locations ?? []).some(
    (location) =>
      location.warnNotChecked === true && placeIds.includes(location.id),
  )
  const canMarkChecked = canEditHere && notCheckedOn
  const markStockChecked = useMarkStockChecked()
  const { t } = useTranslation()
  const locationName = useActiveLocationName()

  const { end, toggle, isPicked, selectAllShown, deselectShown } = select
  // B19: after Update the dialog closes and Select mode ends. A failed save
  // rejects, so the dialog stays open and says so.
  const onSave = useCallback(
    async (input: BulkUpdateItemsBatchInput) => {
      await save(input)
      setDialogOpen(false)
      end()
    },
    [save, end],
  )

  // End Select mode and put the focus on the Select toggle (BP12). Without
  // it, the focus fell to the page body when the bar unmounted.
  const selectButtonRef = useRef<HTMLButtonElement>(null)
  const cancel = useCallback(() => {
    end()
    selectButtonRef.current?.focus()
  }, [end])

  useEffect(() => {
    if (!active) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // Used by a dialog, a menu or the search text, or ends an IME input
      // (`isComposingKey`: also Safari's keyCode 229)
      if (event.defaultPrevented || isComposingKey(event)) return
      cancel()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [active, cancel])

  // The select-all checkbox of the shown rows (select-all checkbox design,
  // section 2): checked, unchecked or mixed; off with nothing shown.
  const selectAllProps = useCallback(
    (shownIds: readonly string[]) => ({
      checked: selectAllState(shownIds, isPicked),
      disabled: shownIds.length === 0,
      onSelectShown: () => selectAllShown(shownIds),
      onDeselectShown: () => deselectShown(shownIds),
    }),
    [isPicked, selectAllShown, deselectShown],
  )

  // The props a main row's `ItemCard` gets: nothing outside Select mode.
  const cardProps = useCallback(
    (item: PantryItem) =>
      active
        ? {
            selectMode: true,
            isChecked: isPicked(item.id),
            onCheckboxToggle: () => toggle(item.id),
          }
        : {},
    [active, isPicked, toggle],
  )

  const { mark } = markStockChecked
  const markChecked = useCallback(async () => {
    const count = select.pickedIds.length
    try {
      await mark(select.pickedIds, placeIds)
    } catch (err) {
      // Select mode stays, so the person can try again
      showSaveError(err)
      return
    }
    toast.success(t('pantry.markChecked.done', { count, name: locationName }))
    end()
  }, [mark, select.pickedIds, placeIds, end, t, locationName])

  return {
    ...select,
    active,
    /** Mark the picked items as checked, then end Select mode. `undefined`
     * when the action does not show (see `canMarkChecked`). */
    markChecked: canMarkChecked ? markChecked : undefined,
    isMarkingChecked: markStockChecked.isPending,
    pickedItems,
    dialogOpen: dialogOpen && canEditHere,
    openDialog: useCallback(() => setDialogOpen(true), []),
    closeDialog: useCallback(() => setDialogOpen(false), []),
    access,
    onSave,
    cardProps,
    selectAllProps,
    cancel,
    selectButtonRef,
  }
}
