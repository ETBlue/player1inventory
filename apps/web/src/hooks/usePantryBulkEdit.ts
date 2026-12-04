import { useCallback, useMemo, useState } from 'react'
import type { BulkUpdateItemsBatchInput } from '@/db/operations'
import type { PantryItem } from '@/types'
import { useBulkItemEdit } from './useBulkItemEdit'
import { useSelectMode } from './useSelectMode'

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
 * The list renders `SelectModeBar` while `active`, passes `cardProps(item)`
 * to each main row's `ItemCard`, and renders `BulkEditDialog` while
 * `dialogOpen`, with `pickedItems`, `access` and `onSave`.
 */
export function usePantryBulkEdit(pickable: readonly PantryItem[]) {
  const pickableIds = useMemo(() => pickable.map((i) => i.id), [pickable])
  const select = useSelectMode(pickableIds)
  const [dialogOpen, setDialogOpen] = useState(false)

  const pickedItems = useMemo(() => {
    const picked = new Set(select.pickedIds)
    return pickable.filter((item) => picked.has(item.id))
  }, [pickable, select.pickedIds])

  const { access, save } = useBulkItemEdit(select.pickedIds, {
    enabled: dialogOpen,
  })

  const { end, toggle, isPicked } = select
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

  // The props a main row's `ItemCard` gets: nothing outside Select mode.
  const cardProps = useCallback(
    (item: PantryItem) =>
      select.active
        ? {
            selectMode: true,
            isChecked: isPicked(item.id),
            onCheckboxToggle: () => toggle(item.id),
          }
        : {},
    [select.active, isPicked, toggle],
  )

  return {
    ...select,
    pickedItems,
    dialogOpen,
    openDialog: useCallback(() => setDialogOpen(true), []),
    closeDialog: useCallback(() => setDialogOpen(false), []),
    access,
    onSave,
    cardProps,
  }
}
