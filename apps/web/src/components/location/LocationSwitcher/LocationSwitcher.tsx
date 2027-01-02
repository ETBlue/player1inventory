import { useNavigate } from '@tanstack/react-router'
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Eye,
  MapPin,
  Pencil,
  Search,
} from 'lucide-react'
import { type KeyboardEvent, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocationWarningMark } from '@/components/location/LocationWarningMark'
import { SearchInput } from '@/components/shared/SearchInput'
import { WarningDot } from '@/components/shared/WarningDot'
import { badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import { useLocationSort } from '@/hooks/useLocationSort'
import { useLocations } from '@/hooks/useLocations'
import { useLocationTreeRows } from '@/hooks/useLocationTreeRows'
import { useLocationWarnings } from '@/hooks/useLocationWarnings'
import { usePermissions } from '@/hooks/usePermissions'
import { hasSubLocations, searchLocationTreeRows } from '@/lib/locationTreeRows'
import { cn } from '@/lib/utils'

/** The indent of one tree level in the switcher, in px. */
const LOCATION_TREE_INDENT = 16

interface LocationSwitcherProps {
  /**
   * `compact` (default) — icon-sized glyph trigger for the contested page
   * toolbars. `full` — full-width trigger showing the location name, sized for
   * the desktop sidebar column.
   */
  variant?: 'compact' | 'full'
  /** Extra classes merged onto the trigger (e.g. `lg:hidden`). */
  className?: string
}

/**
 * Global active-location selector.
 *
 * Mounted twice, and exactly one copy is visible at any width:
 * - `variant="full"` in the desktop `Sidebar` (`hidden lg:flex`), between the
 *   app title and the nav links.
 * - `variant="compact"` in the pantry/shopping/cooking page toolbars, each
 *   passing `className="lg:hidden"` so it disappears once the sidebar appears.
 *
 * LIVE (PR D): selecting a location updates + persists the active-location
 * state and the trigger label, and re-scopes every stock-bearing page —
 * pantry item lists, shopping carts, and cooking availability all read off
 * the active location and refetch when it changes.
 *
 * Both variants share one `DropdownMenu`; only the trigger differs.
 *
 * **View only (households H5 task F.4).** In cloud, a location where the
 * caller's role is `viewer` carries a "View only" badge: on its dropdown row,
 * and on the trigger while it is the active location (the `full` trigger
 * shows the badge; the `compact` one has no room, so it shows a small eye).
 * Both triggers also say it in their accessible name, which holds the
 * visible text "<name> View only" in that order (WCAG 2.5.3 Label in Name,
 * since the review of task F.4). The role comes from
 * `usePermissions().roleAt`, so local mode (every row `organizer`) and a
 * role still loading (`null`) show no badge. A badge only tells; the server
 * refuses a viewer's writes either way.
 *
 * **Sort (households H7b).** The rows follow the person's **Sort by**
 * choice from Settings › Locations (`useLocationSort`, owner decision
 * O53-A): Custom, Name, Last updated or Last visited in cloud; Custom or
 * Name in local mode (O54-B).
 *
 * **Sub-locations (sub-locations plan PR W1a; design 4.2).** The rows are a
 * tree: a sub-location sits indented under its parent, folded by default.
 * A row with sub-locations has a fold button before it (a `menuitem` with
 * `aria-expanded`; picking it keeps the menu open). The branch that holds
 * the active location is open until the person folds it, and every fold
 * state is remembered on the device (`useLocationTreeRows`). The sort
 * applies among the children of each parent. A list with no sub-location
 * looks as it did before: no fold column.
 *
 * **Search (sub-locations plan PR W1b, owner request in the review of
 * #729).** With two or more locations the menu starts with a search box.
 * It filters the tree: a row whose name matches shows, with every row above
 * it, open, so a match is always seen inside its parents
 * (`searchLocationTreeRows`). A parent shown only for a match is muted.
 * While searching there are no fold arrows. The box is a plain text field
 * inside a Radix menu, so it keeps its keys: a letter goes into the box, not
 * to the menu's type-to-find; ArrowDown moves to the first row; Escape with
 * text clears it (`SearchInput`), Escape again closes the menu. While the
 * box has the focus a mouse over a row does not take the focus away. The
 * search is empty each time the menu opens.
 *
 * **Warnings (sub-locations plan PR W3, N14).** A row whose location has
 * something to look at shows the warning icon (`LocationWarningMark`) after its
 * name, with the counts in its name and tooltip. The `full` trigger shows
 * the active location's mark after the name. The `compact` one shows the
 * warning dot (`WarningDot`) at its top-right corner instead (owner review
 * of #763 round 3, 2026-12-30): opening the menu shows which row has the
 * icon. Both triggers end their name in "needs attention" then, because the
 * button's `aria-label` hides the mark's own name. The counts follow
 * `countsOf`: sub-location warnings count only with "Include sub-locations",
 * each by that sub-location's own warning switches.
 *
 * Vendor-name display rule applies: location names render as-stored (no forced
 * casing), in the menu and in the `full` trigger alike. The `compact`
 * single-letter trigger uppercases the first character so it reads naturally as
 * an icon-sized glyph.
 */
export function LocationSwitcher({
  variant = 'compact',
  className,
}: LocationSwitcherProps = {}) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const { data: locations = [] } = useLocations()
  const { activeLocationId, setActiveLocationId, activeLocation } =
    useActiveLocation()
  const { roleAt } = usePermissions()
  const { countsOf } = useLocationWarnings()
  const isViewOnly = (locationId: string) => roleAt(locationId) === 'viewer'

  const activeName = activeLocation?.name ?? ''
  const initial = activeName.trim().charAt(0).toUpperCase()
  const activeViewOnly = activeLocation ? isViewOnly(activeLocation.id) : false
  const triggerLabel = activeViewOnly
    ? t('locationSwitcher.triggerLabelViewOnly', { name: activeName })
    : t('locationSwitcher.triggerLabel', { name: activeName })
  const activeCounts = activeLocation ? countsOf(activeLocation.id) : undefined
  // `countsOf` is `undefined` when there is nothing to show
  const activeHasWarning = activeCounts !== undefined
  // The button's own name: the menu keeps `triggerLabel`
  const buttonLabel = activeHasWarning
    ? `${triggerLabel}${t('locationWarnings.attention')}`
    : triggerLabel

  // The person's own sort, the same as Settings › Locations (households H7b,
  // owner decision O53-A). Custom is the default (O52-A).
  const { sorted } = useLocationSort()
  const ordered = useMemo(() => sorted(locations), [sorted, locations])
  const { visible, all, toggle } = useLocationTreeRows(
    ordered,
    activeLocationId,
  )
  const isTree = hasSubLocations(locations)
  const [query, setQuery] = useState('')
  // Both triggers are inverted only while the list is open (owner review of
  // #763 round 9): in a top bar, inverted means "active", the current view
  // or an open panel (design guide *List toolbars › Inverted means active*).
  // Radix sets `aria-expanded` on the trigger.
  const [menuOpen, setMenuOpen] = useState(false)
  const triggerVariant = menuOpen ? 'neutral' : 'neutral-outline'
  const searching = query.trim() !== ''
  const showSearch = locations.length > 1
  const rows = searching
    ? searchLocationTreeRows(all, query)
    : visible.map((view) => ({ ...view, matched: true }))
  const searchBoxRef = useRef<HTMLDivElement>(null)
  // A Radix menu item takes the focus when the mouse moves over it. While
  // the person types in the search box that would move their typing to the
  // menu, so the move is cancelled then (Radix skips its focus on
  // `defaultPrevented`).
  const keepSearchFocus = (event: { preventDefault: () => void }) => {
    if (searchBoxRef.current?.contains(document.activeElement)) {
      event.preventDefault()
    }
  }
  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      event.currentTarget
        .closest('[data-radix-menu-content]')
        ?.querySelector<HTMLElement>('[role="menuitem"]')
        ?.focus()
      return
    }
    // Escape stays with the box and the menu; every other key is the box's,
    // not the menu's type-to-find
    if (event.key !== 'Escape' && event.key !== 'Tab') event.stopPropagation()
  }

  return (
    <DropdownMenu
      onOpenChange={(open) => {
        setMenuOpen(open)
        if (!open) setQuery('')
      }}
    >
      <DropdownMenuTrigger asChild>
        {variant === 'full' ? (
          <Button
            variant={triggerVariant}
            className={cn('w-full justify-between px-3', className)}
            aria-label={buttonLabel}
          >
            <MapPin aria-hidden="true" />
            <span className="flex-1 min-w-0 truncate text-left">
              {activeName}
            </span>
            <LocationWarningMark counts={activeCounts} />
            {activeViewOnly && <ViewOnlyBadge />}
            <ChevronDown aria-hidden="true" />
          </Button>
        ) : (
          <Button
            size="icon"
            variant={triggerVariant}
            className={cn('relative flex-shrink-0', className)}
            aria-label={buttonLabel}
          >
            <span aria-hidden="true" className="text-sm font-medium">
              {initial}
            </span>
            {activeHasWarning && <WarningDot />}
            {activeViewOnly && (
              <Eye
                aria-hidden="true"
                data-testid="location-switcher-view-only"
                className="absolute -right-1 -bottom-1 size-4 rounded-full border border-accessory-default bg-background-surface p-0.5 text-foreground-muted"
              />
            )}
          </Button>
        )}
      </DropdownMenuTrigger>
      {/* A menu may own only menu items and groups, never a text box (axe
          `aria-required-children` looks inside groups too). So with the
          search box the popup is a dialog that holds the box and a menu of
          the rows; without it the popup is the menu itself. Radix still
          moves the focus through the items either way. */}
      <DropdownMenuContent
        align="start"
        {...(showSearch
          ? {
              role: 'dialog',
              'aria-label': triggerLabel,
              'aria-orientation': undefined,
            }
          : {})}
      >
        {showSearch && (
          <div ref={searchBoxRef}>
            <div className="flex items-center gap-2 border-b border-accessory-default px-2">
              <Search
                aria-hidden="true"
                className="size-4 shrink-0 text-foreground-muted"
              />
              <SearchInput
                label={t('locationSwitcher.search')}
                value={query}
                onValueChange={setQuery}
                className="h-9 px-0 outline-none"
                inputProps={{ onKeyDown: onSearchKeyDown }}
              />
            </div>
            {searching && rows.length === 0 && (
              <p className="px-2 py-3 text-sm text-foreground-muted">
                {t('locationSwitcher.noMatch', { query: query.trim() })}
              </p>
            )}
          </div>
        )}
        <div
          {...(showSearch
            ? {
                role: 'menu',
                'aria-orientation': 'vertical' as const,
                'aria-label': triggerLabel,
                tabIndex: -1,
              }
            : {})}
        >
          {rows.map(({ row: location, depth, childCount, open, matched }) => (
            <div key={location.id} className="flex items-center">
              <DropdownMenuItem
                className={cn(
                  'min-w-0 flex-1 hover:bg-background-elevated',
                  location.id === activeLocationId && 'bg-background-elevated',
                  !matched && 'text-foreground-muted',
                )}
                onPointerMove={keepSearchFocus}
                onPointerLeave={keepSearchFocus}
                onClick={() => setActiveLocationId(location.id)}
              >
                {/* The check of the active location is on the left, before
                  the indent; every row keeps its space. */}
                <Check
                  className={
                    location.id === activeLocationId
                      ? 'opacity-100'
                      : 'opacity-0'
                  }
                />
                <span
                  className="truncate"
                  style={
                    depth > 0
                      ? { marginLeft: depth * LOCATION_TREE_INDENT }
                      : undefined
                  }
                >
                  {location.name}
                </span>
                {/* The warning mark (PR W3, N14). The space keeps the name
                  "Go bag Needs attention: …". */}
                {countsOf(location.id) && (
                  <>
                    {' '}
                    <LocationWarningMark counts={countsOf(location.id)} />
                  </>
                )}
                {/* The space keeps the row's accessible name "Kitchen View only",
                  not "KitchenView only". A flex row does not render it. */}
                {isViewOnly(location.id) && (
                  <>
                    {' '}
                    <ViewOnlyBadge className="ml-auto" />
                  </>
                )}
              </DropdownMenuItem>
              {/* The fold row is at the RIGHT end, like the recipe cards of
                the Cooking page (owner review of #729): a left arrow when
                folded, a down arrow when open. A row with nothing inside
                gets a spacer, so the arrows stay in one column. */}
              {isTree &&
                !searching &&
                (childCount > 0 ? (
                  <DropdownMenuItem
                    aria-expanded={open}
                    aria-label={t('locationTree.toggle', {
                      name: location.name,
                    })}
                    className="shrink-0 px-2"
                    // Opening or folding a branch keeps the menu open
                    onSelect={(event) => {
                      event.preventDefault()
                      toggle(location.id)
                    }}
                  >
                    {open ? (
                      <ChevronDown aria-hidden="true" />
                    ) : (
                      <ChevronLeft aria-hidden="true" />
                    )}
                  </DropdownMenuItem>
                ) : (
                  <span aria-hidden="true" className="w-8 shrink-0" />
                ))}
            </div>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={() => navigate({ to: '/settings/household/locations' })}
          >
            <Pencil />
            <span>{t('locationSwitcher.manage')}</span>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

/**
 * "View only" (owner answer O11: 「僅檢視」). `normal-case` overrides the
 * badge's built-in `capitalize`, so the text reads as written.
 *
 * A `<span>` with the badge classes, not `<Badge>`: `Badge` renders a `<div>`,
 * and a `<div>` inside the trigger `<button>` is not valid HTML (a button may
 * hold only phrasing content). `Badge` has no `asChild`. The classes are the
 * same, and `inline-flex` makes a span lay out like the div did.
 *
 * `bg-background-surface`: the `neutral-outline` variant has no background of
 * its own. On the open menu axe then measured the text against a colour from
 * further down the stack (`#787062`, 1.44:1) instead of the row it sits on, and
 * failed it. An opaque background gives axe, and the eye, one exact pair.
 */
function ViewOnlyBadge({ className }: { className?: string }) {
  const { t } = useTranslation()
  return (
    <span
      className={cn(
        badgeVariants({ variant: 'neutral-outline' }),
        'normal-case bg-background-surface',
        className,
      )}
    >
      {t('locationSwitcher.viewOnly')}
    </span>
  )
}
