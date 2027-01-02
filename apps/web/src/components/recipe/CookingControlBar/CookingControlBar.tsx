import { useNavigate } from '@tanstack/react-router'
import {
  ArrowDown,
  ArrowUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Plus,
  Search,
} from 'lucide-react'
import { type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { SearchInput } from '@/components/shared/SearchInput'
import { SubrowLine } from '@/components/shared/SubrowLine'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useRecipes } from '@/hooks/useRecipes'
import { rowNameEquals } from '@/lib/catalogNameRows'
import { Route } from '@/routes/cooking'

interface CookingControlBarProps {
  allExpanded: boolean
  onExpandAll: () => void
  onCollapseAll: () => void
  /**
   * Left out for a household member (households H5 task F.5): then there
   * is no Create button, and Enter creates nothing.
   */
  onCreateRecipe?: ((name: string) => void) | undefined
  /**
   * Shown under the search row in place of Create, when there is no
   * `onCreateRecipe` (a household member, households H5). It says why.
   */
  createReadOnlyNote?: string | undefined
  /**
   * The Include sub-locations toggle button (`ActiveSubLocationToggle`), after expand all:
   * the other view options group (design guide *Patterns › List Toolbars*). It renders nothing on
   * a location with no sub-locations.
   */
  viewMenu?: ReactNode
}

export function CookingControlBar({
  allExpanded,
  onExpandAll,
  onCollapseAll,
  onCreateRecipe,
  createReadOnlyNote,
  viewMenu,
}: CookingControlBarProps) {
  const { t } = useTranslation()
  const { sort, dir, q } = Route.useSearch()
  const navigate = useNavigate()
  const { data: recipes = [] } = useRecipes()

  const sortLabels = {
    name: t('cookingControlBar.sort.name'),
    recent: t('cookingControlBar.sort.recent'),
    count: t('cookingControlBar.sort.count'),
  }

  const [searchVisible, setSearchVisible] = useState(!!q)

  useEffect(() => {
    if (q) setSearchVisible(true)
  }, [q])

  const setParam = (
    updates: Partial<{
      sort: 'name' | 'recent' | 'count'
      dir: 'asc' | 'desc'
      q: string
    }>,
  ) => {
    navigate({
      to: '/cooking',
      // Typing in the search replaces the history entry, like every search
      // (design guide, *Patterns › Search*): Back leaves the page, it does
      // not walk back one letter at a time
      ...(updates.q !== undefined ? { replace: true } : {}),
      search: (prev) => ({
        sort: (updates.sort ?? prev.sort ?? 'recent') as
          | 'name'
          | 'recent'
          | 'count',
        dir: (updates.dir ?? prev.dir ?? 'asc') as 'asc' | 'desc',
        q: updates.q ?? prev.q ?? '',
        expanded: prev.expanded ?? '',
      }),
    })
  }

  const lowerQ = q.toLowerCase().trim()
  const hasExactTitleMatch = lowerQ
    ? recipes.some((r) => rowNameEquals(r, lowerQ))
    : false

  return (
    <>
      {/* Row 2 of the cooking header (`ListHeaderRows`): the controls */}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="hidden lg:inline text-sm text-foreground-muted">
          {t('cookingControlBar.sortBy')}
        </span>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="default"
              variant="neutral-ghost"
              aria-label={t('itemListToolbar.sortByCriteria')}
              className="px-2 font-normal"
            >
              {sortLabels[sort]}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem
              className={sort === 'name' ? 'bg-background-elevated' : ''}
              onClick={() => setParam({ sort: 'name' })}
            >
              {sortLabels.name}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={sort === 'recent' ? 'bg-background-elevated' : ''}
              onClick={() => setParam({ sort: 'recent' })}
            >
              {sortLabels.recent}
            </DropdownMenuItem>
            <DropdownMenuItem
              className={sort === 'count' ? 'bg-background-elevated' : ''}
              onClick={() => setParam({ sort: 'count' })}
            >
              {sortLabels.count}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <Button
          variant="neutral-ghost"
          size="icon"
          className="lg:w-auto lg:px-3"
          aria-label={
            dir === 'asc'
              ? t('cookingControlBar.sortAscending')
              : t('cookingControlBar.sortDescending')
          }
          onClick={() => setParam({ dir: dir === 'asc' ? 'desc' : 'asc' })}
        >
          {dir === 'asc' ? (
            <ArrowUp className="h-4 w-4" />
          ) : (
            <ArrowDown className="h-4 w-4" />
          )}
          <span className="hidden lg:inline">
            {dir === 'asc'
              ? t('cookingControlBar.sortAsc')
              : t('cookingControlBar.sortDesc')}
          </span>
        </Button>

        {/* Filter group: search (Cooking has no filters) */}
        <Button
          variant={searchVisible ? 'neutral' : 'neutral-ghost'}
          size="icon"
          className="lg:w-auto lg:px-3"
          aria-label={t('cookingControlBar.toggleSearch')}
          aria-pressed={searchVisible}
          onClick={() => {
            if (searchVisible) setParam({ q: '' })
            setSearchVisible((v) => !v)
          }}
        >
          <Search className="h-4 w-4" />
          <span className="hidden lg:inline">
            {t('cookingControlBar.search')}
          </span>
        </Button>

        {/* Other view options: expand or collapse all, then Sub-locations */}
        <Button
          variant="neutral-ghost"
          size="icon"
          className="lg:w-auto lg:px-3"
          aria-label={
            allExpanded
              ? t('cookingControlBar.collapseAll')
              : t('cookingControlBar.expandAll')
          }
          onClick={allExpanded ? onCollapseAll : onExpandAll}
        >
          {allExpanded ? (
            <ChevronsDownUp className="h-4 w-4" />
          ) : (
            <ChevronsUpDown className="h-4 w-4" />
          )}
          <span className="hidden lg:inline">
            {allExpanded
              ? t('cookingControlBar.collapse')
              : t('cookingControlBar.expand')}
          </span>
        </Button>
        {viewMenu}
      </div>

      {/* The search subrow (conditional). Like every subrow under row 2 it
          starts with ONE line above it and draws no line of its own; the
          page header's line follows it (toolbar subrow lines design). */}
      {searchVisible && <SubrowLine />}
      {searchVisible && (
        <div className="flex items-center gap-2 px-3">
          {/* `SearchInput` (design guide, *Patterns › Search*): Escape
              clears the text and keeps the row open, the × button clears,
              and Enter opens New recipe. A key pressed while an IME
              composes is the IME's, and the list filters only on the
              picked characters. */}
          <SearchInput
            label={t('cookingControlBar.searchPlaceholder')}
            value={q}
            onValueChange={(text) => setParam({ q: text })}
            onEnter={() => {
              if (q.trim() && !hasExactTitleMatch) onCreateRecipe?.(q.trim())
            }}
            className="flex-1"
            autoFocus
          />
          {q && !hasExactTitleMatch && onCreateRecipe && (
            <Button
              variant="primary"
              size="sm"
              onClick={() => onCreateRecipe?.(q.trim())}
            >
              <Plus /> {t('itemListToolbar.create')}
            </Button>
          )}
        </div>
      )}
      {searchVisible &&
        q.trim() &&
        !onCreateRecipe &&
        createReadOnlyNote &&
        !hasExactTitleMatch && (
          <p className="px-3 pb-2 text-xs text-foreground-muted">
            {createReadOnlyNote}
          </p>
        )}
    </>
  )
}
