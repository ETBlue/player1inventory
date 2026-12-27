import { useState } from 'react'
import type { StockPlace, TreePantryItem } from '@/lib/treeStock'
import type { PantryItem } from '@/types'

/**
 * Which place the quick edit dialog changes (sub-locations plan PR W2, owner
 * answer N6). Pass the pantry line the person opened.
 *
 * | The line | `item` | `places` |
 * |---|---|---|
 * | today's line (own view, or only at the active location) | the line | none |
 * | in one sub-location only | that place's own row | none |
 * | in two or more places | the picked place's own row (the first place until a pick) | every place |
 *
 * Pass `item` to `useQuickUpdateSave` and to `QuickUpdateDialog`, and
 * `places` and `onSelectPlace` to the dialog. The pick is kept per item while
 * the page is open.
 */
export function useQuickUpdatePlace(line: TreePantryItem | null): {
  item: PantryItem | null
  places: StockPlace[] | undefined
  onSelectPlace: (locationId: string) => void
} {
  const [picked, setPicked] = useState<{
    itemId: string
    locationId: string
  } | null>(null)

  const places = line?.places
  const pickedHere =
    picked && line && picked.itemId === line.id ? picked.locationId : undefined
  const chosen =
    places?.find((place) => place.locationId === pickedHere) ?? places?.[0]

  return {
    item: line ? (chosen?.item ?? line) : null,
    places: places && places.length > 1 ? places : undefined,
    onSelectPlace: (locationId) => {
      if (line) setPicked({ itemId: line.id, locationId })
    },
  }
}
