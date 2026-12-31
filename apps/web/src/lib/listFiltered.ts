// "Is the list filtered?" for the Select all shown rule (design guide
// *Patterns › List Toolbars*, *The select-all checkbox*): Select all shows
// only while a search, a filter or a view such as "checked only" narrows
// the list. One function, so every list reads the rule the same way.
import type { FilterState } from '@/lib/filterUtils'
import type { TrackingUnitFilter } from '@/lib/trackingUnitFilter'

export interface ListFilterInput {
  /** The search text. Only spaces is no search. */
  search?: string
  /** The tag filters. */
  filterState?: FilterState
  selectedVendorIds?: readonly string[]
  selectedRecipeIds?: readonly string[]
  /** Leave out on a list that has no Consumable filter. */
  consumableFilter?: string
  trackingUnitFilter?: TrackingUnitFilter
  /** The Effects filter is on (`useEffectFilter().active`). */
  effectActive?: boolean
  /** A view of the list that hides rows, such as "checked only", is on. */
  viewActive?: boolean
}

export function isListFiltered({
  search = '',
  filterState = {},
  selectedVendorIds = [],
  selectedRecipeIds = [],
  consumableFilter = 'all',
  trackingUnitFilter,
  effectActive = false,
  viewActive = false,
}: ListFilterInput): boolean {
  return (
    search.trim() !== '' ||
    Object.values(filterState).some((ids) => ids.length > 0) ||
    selectedVendorIds.length > 0 ||
    selectedRecipeIds.length > 0 ||
    consumableFilter !== 'all' ||
    (trackingUnitFilter !== undefined && trackingUnitFilter.kind !== 'all') ||
    effectActive ||
    viewActive
  )
}
