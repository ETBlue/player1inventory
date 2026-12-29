import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import type { LocationWarningCounts } from '@p1i/types'
import { Link } from '@tanstack/react-router'
import {
  ChevronDown,
  ChevronLeft,
  GripVertical,
  Lock,
  MapPin,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LocationWarningMark } from '@/components/location/LocationWarningMark'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { Button } from '@/components/ui/button'
import { Card, CardTitle } from '@/components/ui/card'
import type { LocationRole } from '@/generated/graphql'
import { useLocationTreeRows } from '@/hooks/useLocationTreeRows'
import { hasSubLocations, reorderAmongSiblings } from '@/lib/locationTreeRows'
import { cn } from '@/lib/utils'
import type { Location } from '@/types'

/**
 * A row. `myRole` and `hasOrganizer` are read only when `showRoles` is on
 * (cloud, households H5 task F.3). `myRole: null` means the caller has no role
 * there: the row says "No access".
 */
export type LocationListItem = Location & {
  myRole?: LocationRole | null
  hasOrganizer?: boolean
}

interface LocationListProps {
  locations: LocationListItem[]
  onReorder: (orderedIds: string[]) => void
  /**
   * The household role to manage locations (owner or manager). Since owner
   * review round 4 of #729 the rows have no Delete: it is on the location's
   * Info tab. Here it is only the default of `canReorder`. Default `true`.
   */
  canManage?: boolean
  /**
   * Drag handles. Since households H7b the order is the person's own
   * (decision T78), so every household role may drag. The settings page
   * turns it off when the sort is not **Custom**: a drag in a list sorted by
   * name would save an order the person cannot see. Default: `canManage`.
   */
  canReorder?: boolean
  /** Show the caller's role and the "No organizer" mark. Cloud only. */
  showRoles?: boolean
  /**
   * Whether the row's name is a link to the location's page,
   * `/settings/household/locations/$id` (households H5c, task H.6). The name
   * is edited there since 2026-12-07 (owner request), so the list has no
   * Rename button. The page passes `usePermissions().canOpenLocationPage`
   * (every row in local mode). Default: no row is a link. A list with a link
   * needs the router in context.
   */
  canOpen?: (location: LocationListItem) => boolean
  /**
   * The counts of each row's warning mark (sub-locations plan PR W3;
   * `useLocationWarnings().countsOf`). Default: no row shows a mark.
   */
  warningsOf?: (locationId: string) => LocationWarningCounts | undefined
  /**
   * The location whose branch is open by default (the active location).
   * Sub-locations (sub-locations plan PR W1a; design 4.6): the rows are a
   * tree, folded by default, with the fold states shared with the
   * switchers (`useLocationTreeRows`). Default: none.
   */
  activeId?: string | null
}

/** The indent of one tree level in the list, in px. */
const LOCATION_LIST_INDENT = 24

// ----- Sortable / static location row -----

interface LocationRowProps {
  location: LocationListItem
  isDefault: boolean
  canReorder: boolean
  showRoles: boolean
  canOpen: boolean
  /** The warning mark's counts (PR W3); `undefined` shows no mark. */
  warnings: LocationWarningCounts | undefined
  /** The row's level in the tree (0 = a top location) */
  depth: number
  /**
   * The fold button: `undefined` in a list with no sub-location (no fold
   * column), `null` for a row with nothing inside it (a spacer).
   */
  fold: { open: boolean; onToggle: () => void } | null | undefined
}

function LocationRow({
  location,
  isDefault,
  canReorder,
  showRoles,
  canOpen,
  warnings,
  depth,
  fold,
}: LocationRowProps) {
  const { t } = useTranslation()
  const canDrag = canReorder && !isDefault
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: location.id, disabled: !canDrag })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    touchAction: 'none' as const,
  }

  return (
    <li
      ref={setNodeRef}
      style={{
        ...style,
        ...(depth > 0 ? { paddingLeft: depth * LOCATION_LIST_INDENT } : {}),
      }}
    >
      <Card
        className={cn(
          // 40 px tall like before, when the Delete button set the height
          // (issue #541)
          'grid min-h-10 items-center gap-4 py-1',
          fold === undefined
            ? 'grid-cols-[auto_1fr]'
            : 'grid-cols-[auto_1fr_auto]',
        )}
      >
        {/* Drag handle — locked for the default location, absent when the
            list may not be dragged (a sort other than Custom) */}
        {isDefault ? (
          <Lock className="h-4 w-4 text-foreground-muted" />
        ) : !canReorder ? (
          <span aria-hidden="true" className="w-4" />
        ) : (
          <button
            type="button"
            className="cursor-grab active:cursor-grabbing text-foreground-muted hover:text-foreground"
            aria-label={t('settings.locations.dragToReorder', {
              name: location.name,
            })}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        {/* The name row, then the description as a muted second line
            (notes plan PR 6, design D7). `pl-6` lines it up with the name,
            after the map pin. */}
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 truncate">
            <MapPin className="h-4 w-4 shrink-0 text-foreground-muted" />
            {/* The name only is the link, never the whole row: the drag
              handle keeps its own listeners, so a click on the link never
              starts a drag. Delete is on the location's Info tab.
              The link is named "Open Kitchen", which holds the visible
              name (WCAG 2.5.3). It is underlined at rest, like the links
              in `MemberList`, so it reads as a link without a hover. */}
            {canOpen ? (
              <Link
                to="/settings/household/locations/$id"
                params={{ id: location.id }}
                aria-label={t('settings.locations.open', {
                  name: location.name,
                })}
                // `underline-offset-2`, not 4: `truncate` clips the link to
                // its line box (17.5 px), and a 4 px offset drew the line
                // outside it, so no underline showed (measured 2026-12-07).
                className="font-medium truncate underline underline-offset-2"
              >
                {location.name}
              </Link>
            ) : (
              <span className="font-medium truncate">{location.name}</span>
            )}
            <LocationWarningMark counts={warnings} />
            {isDefault && (
              <span className="text-xs font-normal text-foreground-muted">
                {t('settings.locations.defaultHint')}
              </span>
            )}
            {showRoles && (
              <span className="text-xs font-normal text-foreground-muted">
                {/* Read as "Kitchen, Your role: Viewer", not "Kitchen Viewer". */}
                <span className="sr-only">
                  {t('settings.locations.yourRole')}{' '}
                </span>
                {location.myRole
                  ? t(`roles.location.${location.myRole}`)
                  : t('settings.locations.noAccess')}
              </span>
            )}
            {showRoles && location.hasOrganizer === false && (
              <span className="text-xs font-normal text-importance-destructive-foreground">
                {t('settings.locations.noOrganizer')}
              </span>
            )}
          </CardTitle>
          <DescriptionLine text={location.description} className="pl-6" />
        </div>

        {/* The fold button, at the right end, like the
            recipe cards of the Cooking page (owner review of #729): a
            left arrow when folded, a down arrow when open. A row with
            nothing inside gets a spacer of the same size, so the arrows
            stay in one column. */}
        {fold === null && (
          <span
            aria-hidden="true"
            data-testid="location-fold-spacer"
            className="h-8 w-8"
          />
        )}
        {fold && (
          <Button
            size="icon"
            variant="neutral-ghost"
            aria-expanded={fold.open}
            aria-label={t('locationTree.toggle', { name: location.name })}
            onClick={fold.onToggle}
          >
            {fold.open ? (
              <ChevronDown aria-hidden="true" className="h-4 w-4" />
            ) : (
              <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            )}
          </Button>
        )}
      </Card>
    </li>
  )
}

// ----- List -----

export function LocationList({
  locations,
  onReorder,
  canManage = true,
  canReorder = canManage,
  showRoles = false,
  canOpen = () => false,
  activeId: activeLocationId = null,
  warningsOf = () => undefined,
}: LocationListProps) {
  const { t } = useTranslation()
  const [activeId, setActiveId] = useState<string | null>(null)
  const isTree = hasSubLocations(locations)
  const { visible, toggle } = useLocationTreeRows(locations, activeLocationId)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  const handleDragStart = (event: DragEndEvent) => {
    setActiveId(event.active.id as string)
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveId(null)
    if (!over || active.id === over.id) return

    // A drag reorders among the rows of one parent only; a drop on a row
    // of another parent is ignored (design 4.6: moving INTO another
    // location is never a drag). The answer is the full list, parents
    // before children, as `reorderLocations` asks.
    const orderedIds = reorderAmongSiblings(
      locations,
      String(active.id),
      String(over.id),
    )
    if (orderedIds) onReorder(orderedIds)
  }

  const handleDragCancel = () => setActiveId(null)

  const activeLocation = activeId
    ? locations.find((l) => l.id === activeId)
    : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <SortableContext
        items={visible.map((view) => view.row.id)}
        strategy={verticalListSortingStrategy}
      >
        <p className="sr-only" id="location-dnd-instructions">
          {t('settings.locations.dragInstructions')}
        </p>
        {/* No `role="list"`. Safari with VoiceOver may drop the list role
            from a <ul> with `list-style: none`, but Biome refuses the
            attribute here (`noRedundantRoles`), and lint-staged's
            `--unsafe` fix would delete it at commit time. */}
        <ul className="flex flex-col gap-px">
          {visible.map(({ row: location, depth, childCount, open }) => (
            <LocationRow
              key={location.id}
              depth={depth}
              fold={
                !isTree
                  ? undefined
                  : childCount > 0
                    ? { open, onToggle: () => toggle(location.id) }
                    : null
              }
              location={location}
              // Only a LOCAL row can be the default. Cloud rows carry no
              // `isDefault` (task 3.12): every cloud row can be dragged and
              // deleted, the last one too (since households H5 task F.7).
              isDefault={location.isDefault === true}
              canReorder={canReorder}
              showRoles={showRoles}
              canOpen={canOpen(location)}
              warnings={warningsOf(location.id)}
            />
          ))}
        </ul>
      </SortableContext>

      <DragOverlay>
        {activeLocation && (
          <div className="flex items-center gap-2 px-3 py-2 bg-background-surface border border-border rounded-md shadow-lg opacity-dragging">
            <GripVertical className="h-4 w-4 text-foreground-muted" />
            <div className="min-w-0">
              <span className="text-sm font-medium">{activeLocation.name}</span>
              <DescriptionLine text={activeLocation.description} />
            </div>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
