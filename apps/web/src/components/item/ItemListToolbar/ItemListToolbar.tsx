// src/components/ItemListToolbar.tsx

import {
  ArrowDown,
  ArrowUp,
  Filter,
  ListChevronsUpDown,
  Plus,
  Search,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemFilters } from '@/components/item/ItemFilters'
import { CheckedOnlyToggle } from '@/components/shared/CheckedOnlyToggle'
import { FilterStatus } from '@/components/shared/FilterStatus'
import { SearchInput } from '@/components/shared/SearchInput'
import { SubrowLine } from '@/components/shared/SubrowLine'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { CheckedOnlyView } from '@/hooks/useCheckedOnlyView'
import { useEffectFilter } from '@/hooks/useEffectFilter'
import { useTags } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import type { SortDirection, SortField } from '@/lib/sortUtils'
import { filterItemsByTrackingUnit } from '@/lib/trackingUnitFilter'
import type { Item, Recipe, Vendor } from '@/types'

interface ItemListToolbarProps {
  // Sort (from useSortFilter)
  sortBy: SortField
  sortDirection: SortDirection
  onSortChange: (field: SortField, direction: SortDirection) => void

  // Tags toggle — only shown when this prop is provided
  // (shopping page omits it; pantry + assignment pages include it)
  isRelationsToggleEnabled?: boolean

  // Items — for FilterStatus counts and ItemFilters available options
  items?: Item[]

  // Toolbar Row 1 customization
  className?: string // passed to <Toolbar>
  // `row1` (default): the row 1 look, a surface background and a 2px line.
  // `row2`: no background and no border, for row 2 of `ListHeaderRows`
  // (bulk edit polish, decision BP5).
  variant?: 'row1' | 'row2'
  leading?: ReactNode // left of controls row
  children?: ReactNode // right of controls row (add item, etc.)
  /**
   * A view option after the relations toggle (the "other view options"
   * group, after the filter group; design guide *Patterns › List Toolbars*,
   * *The groups of row 2*): the
   * Include sub-locations toggle button (`ActiveSubLocationToggle`, design guide
   * *Patterns › List Toolbars*). It renders nothing on a location with no
   * sub-locations.
   */
  viewMenu?: ReactNode
  /**
   * The "Checked only" filter of a list with ticks (`useCheckedOnlyView`).
   * It hides rows, so it is a filter: its button goes in the filter group,
   * just before search; it counts in "Showing X of Y"; and "Clear filter"
   * turns it off (design guide *Patterns › List Toolbars*, *Checked only*).
   */
  checkedOnly?: CheckedOnlyView

  // Search/create callbacks — triggered when search has no exact name match
  onSearchSubmit?: (query: string) => void
  onCreateFromSearch?: ((query: string) => void) | undefined
  // Shown under the search row where the Create button would have shown,
  // when the caller passes no `onCreateFromSearch` (a household member,
  // households H5). It says why there is no Create. Same trigger as the
  // button: a search with no exact match.
  createReadOnlyNote?: string | undefined
  hasExactMatch?: boolean // pass true when the GLOBAL catalog contains an exact case-insensitive match — NOT the visible/filtered list (see #245)
  vendors?: Vendor[]
  recipes?: Recipe[]
  hideVendorFilter?: boolean
  hideRecipeFilter?: boolean
  // When true: no Consumable filter (a list of consumable items only, the
  // recipe Items tab)
  hideConsumableFilter?: boolean
  // When true: hides the Filters toggle button (caller renders filters externally)
  hideFiltersToggle?: boolean
  isCreating?: boolean
  // When false: hides the entire sort section (dropdown + direction button). Default: true.
  showSort?: boolean
  // When false: hides the search toggle button and the collapsible search input row. Default: true.
  showSearch?: boolean
}

export function ItemListToolbar({
  sortBy,
  sortDirection,
  onSortChange,
  isRelationsToggleEnabled,
  items = [],
  className,
  variant = 'row1',
  leading,
  children,
  viewMenu,
  checkedOnly,
  onSearchSubmit,
  onCreateFromSearch,
  createReadOnlyNote,
  hasExactMatch,
  vendors,
  recipes,
  hideVendorFilter,
  hideRecipeFilter,
  hideConsumableFilter,
  hideFiltersToggle,
  isCreating,
  showSort = true,
  showSearch = true,
}: ItemListToolbarProps) {
  const { t } = useTranslation()

  const sortLabels: Record<SortField, string> = {
    expiring: t('itemListToolbar.sortExpiringSoon'),
    name: t('itemListToolbar.sortName'),
    stock: t('itemListToolbar.sortStock'),
    purchased: t('itemListToolbar.sortLastPurchased'),
  }

  const { data: tags = [] } = useTags()
  const {
    search,
    filterState,
    selectedVendorIds,
    selectedRecipeIds,
    consumableFilter: urlConsumableFilter,
    trackingUnitFilter,
    isFiltersVisible,
    isTagsVisible,
    setSearch,
    setIsFiltersVisible,
    setIsTagsVisible,
    clearAllFilters,
    effectPicks,
  } = useUrlSearchAndFilters()
  const effect = useEffectFilter()
  // With no Consumable filter on screen, a value left in the URL does not count
  const consumableFilter = hideConsumableFilter ? 'all' : urlConsumableFilter

  // searchVisible is internal state, initialized to true when q is non-empty.
  // The effect ensures the search row opens when navigating back to a URL with ?q=
  // (the lazy initializer may fire before the router state catches up on SPA navigation).
  const [searchVisible, setSearchVisible] = useState(() => search !== '')
  useEffect(() => {
    if (search) setSearchVisible(true)
  }, [search])

  const hasActiveFilters =
    Object.values(filterState).some((tagIds) => tagIds.length > 0) ||
    selectedVendorIds.length > 0 ||
    selectedRecipeIds.length > 0 ||
    consumableFilter !== 'all' ||
    trackingUnitFilter.kind !== 'all' ||
    effectPicks.length > 0 ||
    (checkedOnly?.on ?? false)

  // Pass tags to enable descendant expansion (selecting a parent tag matches its children too)
  const tagFiltered = filterItems(items, filterState, tags)
  const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
  const otherFiltered = filterItemsByTrackingUnit(
    filterItemsByConsumable(
      filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes ?? []),
      consumableFilter,
    ),
    trackingUnitFilter,
  )
  // The Effects axis is the last step: the other axes filter first (design
  // 10.11.1). A page with no filters (`hideFiltersToggle`: the shelf, vendor
  // and recipe views) does not filter by effect, even with `f_effects` in
  // its URL.
  const effectOn = effect.active && !hideFiltersToggle
  const axesFiltered = effectOn ? effect.filter(otherFiltered) : otherFiltered
  const filteredCount = checkedOnly
    ? checkedOnly.filter(axesFiltered).length
    : axesFiltered.length
  const totalCount = items.length

  const handleCriteriaChange = (field: SortField) => {
    onSortChange(field, sortDirection)
  }

  const handleDirectionToggle = () => {
    onSortChange(sortBy, sortDirection === 'asc' ? 'desc' : 'asc')
  }

  // Enter in the search opens Add Item (or the page's own search action)
  // when there is text with no exact match. `SearchInput` never calls it
  // while an IME composes, and its Escape clears the text first and marks
  // the key as used, so Select mode stays (bulk edit polish, BP11).
  const handleSearchEnter = () => {
    const createOrSearch = onCreateFromSearch ?? onSearchSubmit
    if (createOrSearch && !hasExactMatch && search.trim()) {
      createOrSearch(search.trim())
    }
  }

  return (
    <>
      {/* Row 1: always visible toolbar */}
      <Toolbar
        variant={variant}
        className={`grid grid-cols-[1fr_auto_auto] gap-2 ${className !== undefined ? className : ''}`}
      >
        {leading && <div className="flex items-center gap-2">{leading}</div>}

        {/* Smaller gaps below `lg`: on a 390 px phone the pantry list row
            (with Select and Add, bulk edit items task B.7) is full, and the
            sort trigger must keep 24 px (WCAG 2.5.8, target-size). */}
        <div className="flex items-center gap-1 lg:gap-2 truncate">
          {showSort && (
            <div className="flex items-center gap-1 lg:gap-2 lg:ml-2 truncate">
              <span className="hidden lg:inline text-sm text-foreground-muted">
                {t('itemListToolbar.sortBy')}
              </span>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    size="default"
                    variant="neutral-ghost"
                    aria-label={t('itemListToolbar.sortByCriteria')}
                    className="px-0 min-w-6 font-normal truncate"
                  >
                    <span className="truncate">{sortLabels[sortBy]}</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent>
                  <DropdownMenuItem
                    className={
                      sortBy === 'expiring' ? 'bg-background-elevated' : ''
                    }
                    onClick={() => handleCriteriaChange('expiring')}
                  >
                    {t('itemListToolbar.sortExpiringSoon')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={
                      sortBy === 'name' ? 'bg-background-elevated' : ''
                    }
                    onClick={() => handleCriteriaChange('name')}
                  >
                    {t('itemListToolbar.sortName')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={
                      sortBy === 'stock' ? 'bg-background-elevated' : ''
                    }
                    onClick={() => handleCriteriaChange('stock')}
                  >
                    {t('itemListToolbar.sortStock')}
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={
                      sortBy === 'purchased' ? 'bg-background-elevated' : ''
                    }
                    onClick={() => handleCriteriaChange('purchased')}
                  >
                    {t('itemListToolbar.sortLastPurchased')}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Button
                size="icon"
                variant="neutral-ghost"
                onClick={handleDirectionToggle}
                aria-label={t('itemListToolbar.toggleSortDirection')}
                className="lg:w-auto lg:px-3 flex-shrink-0"
              >
                {sortDirection === 'asc' ? <ArrowUp /> : <ArrowDown />}
                <span className="hidden lg:inline">
                  {sortDirection === 'asc' ? t('common.asc') : t('common.desc')}
                </span>
              </Button>
            </div>
          )}

          {/* Filter group: filters, Checked only, then search, always the
              last of the group */}
          {!hideFiltersToggle && (
            <Button
              size="icon"
              variant={isFiltersVisible ? 'neutral' : 'neutral-ghost'}
              onClick={() => setIsFiltersVisible(!isFiltersVisible)}
              aria-label={t('itemListToolbar.toggleFilters')}
              aria-pressed={isFiltersVisible}
              className="lg:w-auto lg:px-3 flex-shrink-0"
            >
              <Filter />
              <span className="hidden lg:inline">{t('common.filters')}</span>
            </Button>
          )}

          {checkedOnly && (
            <CheckedOnlyToggle
              pressed={checkedOnly.on}
              onToggle={checkedOnly.toggle}
            />
          )}

          {showSearch && (
            <Button
              size="icon"
              variant={searchVisible ? 'neutral' : 'neutral-ghost'}
              onClick={() => {
                if (searchVisible) {
                  setSearch('')
                }
                setSearchVisible((v) => !v)
              }}
              aria-label={t('itemListToolbar.toggleSearch')}
              aria-pressed={searchVisible}
              className="lg:w-auto lg:px-3 flex-shrink-0"
            >
              <Search />
              <span className="hidden lg:inline">{t('common.search')}</span>
            </Button>
          )}

          {/* Other view options: relations, then Sub-locations */}
          {isRelationsToggleEnabled && (
            <Button
              size="icon"
              variant={isTagsVisible ? 'neutral' : 'neutral-ghost'}
              onClick={() => setIsTagsVisible(!isTagsVisible)}
              aria-label={t('itemListToolbar.toggleRelations')}
              aria-pressed={isTagsVisible}
              className="lg:w-auto lg:px-3 flex-shrink-0"
            >
              <ListChevronsUpDown />
              <span className="hidden lg:inline">{t('common.relations')}</span>
            </Button>
          )}

          {viewMenu}
        </div>

        {/* Actions, aligned to the right edge (Select) */}
        {children && (
          <div className="flex items-center gap-1 lg:gap-2">{children}</div>
        )}
      </Toolbar>

      {/* Each subrow under the toolbar starts with ONE line above it, never
          under it (toolbar subrow lines design). The filter subrow is the
          filter row and its status row; with the filters closed but a filter
          still on, only the status row shows, and it still gets the line. */}
      {(isFiltersVisible || hasActiveFilters) && <SubrowLine />}

      {/* Row 2: filters — disabled while searching */}
      {isFiltersVisible && (
        <ItemFilters
          items={items}
          disabled={!!search}
          vendors={vendors ?? []}
          recipes={recipes ?? []}
          hideVendorFilter={hideVendorFilter ?? false}
          hideRecipeFilter={hideRecipeFilter ?? false}
          hideConsumableFilter={hideConsumableFilter ?? false}
        />
      )}

      {/* Row 3: filter status — grey out while searching */}
      {(isFiltersVisible || hasActiveFilters) && (
        <FilterStatus
          filteredCount={filteredCount}
          totalCount={totalCount}
          hasActiveFilters={hasActiveFilters}
          onClearAll={() => {
            clearAllFilters()
            checkedOnly?.off()
          }}
          disabled={!!search}
        />
      )}

      {/* Row 4: search input */}
      {showSearch && searchVisible && (
        <>
          <SubrowLine />

          <div className="flex items-center gap-2 px-3">
            <SearchInput
              label={t('itemListToolbar.searchPlaceholder')}
              value={search}
              onValueChange={setSearch}
              onEnter={handleSearchEnter}
              autoFocus
            />
            {search && onCreateFromSearch && !hasExactMatch && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onCreateFromSearch(search.trim())}
                aria-label={t('itemListToolbar.createItem')}
                icon={<Plus />}
                isLoading={!!isCreating}
              >
                {t('itemListToolbar.create')}
              </Button>
            )}
          </div>
          {search.trim() &&
            !onCreateFromSearch &&
            createReadOnlyNote &&
            !hasExactMatch && (
              <p className="px-3 pb-2 text-xs text-foreground-muted">
                {createReadOnlyNote}
              </p>
            )}
        </>
      )}
    </>
  )
}
