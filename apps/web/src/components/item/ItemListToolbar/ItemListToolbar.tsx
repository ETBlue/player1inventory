// src/components/ItemListToolbar.tsx

import {
  ArrowDown,
  ArrowUp,
  Filter,
  ListChevronsUpDown,
  Plus,
  Search,
  X,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ItemFilters } from '@/components/item/ItemFilters'
import { FilterStatus } from '@/components/shared/FilterStatus'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { SM_MEDIA_QUERY, useMediaQuery } from '@/hooks/useIsDesktop'
import { useTags } from '@/hooks/useTags'
import { useUrlSearchAndFilters } from '@/hooks/useUrlSearchAndFilters'
import {
  filterItems,
  filterItemsByConsumable,
  filterItemsByRecipes,
  filterItemsByVendors,
} from '@/lib/filterUtils'
import type { SortDirection, SortField } from '@/lib/sortUtils'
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
  // When true: hides the Filters toggle button (caller renders filters externally)
  hideFiltersToggle?: boolean
  isCreating?: boolean
  // When false: hides the entire sort section (dropdown + direction button). Default: true.
  showSort?: boolean
  // When false: hides the search toggle button and the collapsible search input row. Default: true.
  showSearch?: boolean
  // Below `sm` (phones), put the sort, relations, filters and search buttons
  // in a second row, under `leading` and `children`. The Pantry list needs
  // it: with Select and Add in one row, the buttons overlapped at 360 px and
  // 320 px (bulk edit items, main session review M2 of tasks B.7 and B.8).
  stackOnPhone?: boolean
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
  onSearchSubmit,
  onCreateFromSearch,
  createReadOnlyNote,
  hasExactMatch,
  vendors,
  recipes,
  hideVendorFilter,
  hideRecipeFilter,
  hideFiltersToggle,
  isCreating,
  showSort = true,
  showSearch = true,
  stackOnPhone = false,
}: ItemListToolbarProps) {
  const { t } = useTranslation()
  // `stackOnPhone` below `sm`: `children` goes BEFORE the middle group in
  // the DOM, so the Tab order follows the two rows (row 1: `leading`,
  // `children`; row 2: sort ... search). From `sm` up the row is one, and
  // `children` comes last again. Only the order changes; nothing is
  // rendered twice (final review of PR B, item 3).
  const isSmUp = useMediaQuery(SM_MEDIA_QUERY)
  const childrenFirst = stackOnPhone && !isSmUp
  const childrenSlot = children && (
    <div className="flex items-center gap-2">{children}</div>
  )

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
    consumableFilter,
    isFiltersVisible,
    isTagsVisible,
    setSearch,
    setIsFiltersVisible,
    setIsTagsVisible,
    clearAllFilters,
  } = useUrlSearchAndFilters()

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
    consumableFilter !== 'all'

  // Pass tags to enable descendant expansion (selecting a parent tag matches its children too)
  const tagFiltered = filterItems(items, filterState, tags)
  const vendorFiltered = filterItemsByVendors(tagFiltered, selectedVendorIds)
  const filteredCount = filterItemsByConsumable(
    filterItemsByRecipes(vendorFiltered, selectedRecipeIds, recipes ?? []),
    consumableFilter,
  ).length
  const totalCount = items.length

  const handleCriteriaChange = (field: SortField) => {
    onSortChange(field, sortDirection)
  }

  const handleDirectionToggle = () => {
    onSortChange(sortBy, sortDirection === 'asc' ? 'desc' : 'asc')
  }

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      const createOrSearch = onCreateFromSearch ?? onSearchSubmit
      if (createOrSearch && !hasExactMatch && search.trim()) {
        createOrSearch(search.trim())
      }
    }
    if (e.key === 'Escape') {
      setSearch('')
    }
  }

  return (
    <>
      {/* Row 1: always visible toolbar */}
      <Toolbar
        className={`grid ${stackOnPhone ? 'grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_auto]' : 'grid-cols-[1fr_auto_auto]'} gap-2 ${variant === 'row2' ? 'bg-transparent border-none' : ''} ${className !== undefined ? className : ''}`}
      >
        {leading && <div className="flex items-center gap-2">{leading}</div>}
        {childrenFirst && childrenSlot}

        {/* Smaller gaps below `lg`: on a 390 px phone the pantry list row
            (with Select and Add, bulk edit items task B.7) is full, and the
            sort trigger must keep 24 px (WCAG 2.5.8, target-size). */}
        <div
          className={`flex items-center gap-1 lg:gap-2 truncate ${stackOnPhone ? 'col-span-2 row-start-2 sm:col-span-1 sm:row-start-auto' : ''}`}
        >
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
        </div>

        {!childrenFirst && childrenSlot}
      </Toolbar>

      {/* Row 2: filters — disabled while searching */}
      {isFiltersVisible && (
        <>
          <div className="h-px bg-accessory-default" />
          <ItemFilters
            items={items}
            disabled={!!search}
            vendors={vendors ?? []}
            recipes={recipes ?? []}
            hideVendorFilter={hideVendorFilter ?? false}
            hideRecipeFilter={hideRecipeFilter ?? false}
          />
        </>
      )}

      {/* Row 3: filter status — grey out while searching */}
      {(isFiltersVisible || hasActiveFilters) && (
        <FilterStatus
          filteredCount={filteredCount}
          totalCount={totalCount}
          hasActiveFilters={hasActiveFilters}
          onClearAll={clearAllFilters}
          disabled={!!search}
        />
      )}

      {/* Row 4: search input */}
      {showSearch && searchVisible && (
        <>
          <div className="h-px bg-accessory-default" />

          <div className="flex items-center gap-2 px-3">
            <Input
              placeholder={t('itemListToolbar.searchPlaceholder')}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              className="border-none shadow-none bg-transparent h-auto py-2 text-sm"
              autoFocus
            />
            {search && (
              <>
                <Button
                  size="icon"
                  variant="neutral-ghost"
                  className="h-6 w-6 shrink-0"
                  onClick={() => setSearch('')}
                  aria-label={t('itemListToolbar.clearSearch')}
                >
                  <X />
                </Button>
                {onCreateFromSearch && !hasExactMatch && (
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
              </>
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
