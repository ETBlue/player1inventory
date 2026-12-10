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
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { createFileRoute, Link } from '@tanstack/react-router'
import {
  ArrowLeft,
  GripVertical,
  Lock,
  Plus,
  SlidersVertical,
  SquareMousePointer,
  Trash2,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { HouseholdPageTitle } from '@/components/settings/HouseholdPageTitle'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { EmptyState } from '@/components/shared/EmptyState'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Toolbar } from '@/components/shared/Toolbar'
import {
  AddShelfDialog,
  type CreateShelfInput,
} from '@/components/shelf/AddShelfDialog'
import { Button } from '@/components/ui/button'
import { Card, CardMetadata, CardTitle } from '@/components/ui/card'
import { useItems } from '@/hooks'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useRecipes } from '@/hooks/useRecipes'
import {
  useCreateShelfMutation,
  useDeleteShelfMutation,
  useReorderShelvesMutation,
  useShelvesQuery,
} from '@/hooks/useShelves'
import { useTags } from '@/hooks/useTags'
import { settingsShelfRows } from '@/lib/entityListOrder'
import { showSaveError } from '@/lib/saveError'
import { countSelectedFilters, matchesFilterConfig } from '@/lib/shelfUtils'
import type { Shelf } from '@/types'

export const Route = createFileRoute('/settings/household/shelves/')({
  component: ShelfSettingsPage,
})

// ----- Sortable shelf row -----

interface SortableShelfRowProps {
  shelf: Shelf
  itemCount: number
  /**
   * Left out for a household member (households H5 task F.5): the row then
   * has no drag handle and no Delete button.
   */
  onDelete?: () => Promise<void>
}

function SortableShelfRow({
  shelf,
  itemCount,
  onDelete,
}: SortableShelfRowProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: shelf.id, disabled: !onDelete })

  // Only filter shelves have filters at all — a selection shelf omits the count
  // entirely rather than reporting a meaningless "0 filters".
  const filterCount =
    shelf.type === 'filter' ? countSelectedFilters(shelf.filterConfig) : null

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    touchAction: 'none' as const,
  }

  return (
    <div ref={setNodeRef} style={style}>
      <Card className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-4 py-1">
        {/* Left side: drag handle + icon + name + count */}
        {onDelete ? (
          <button
            type="button"
            className="cursor-grab active:cursor-grabbing text-foreground-muted hover:text-foreground"
            aria-label={t('settings.locations.dragToReorder', {
              name: displayName(shelf),
            })}
            {...attributes}
            {...listeners}
          >
            <GripVertical className="h-4 w-4" />
          </button>
        ) : (
          // Keeps the first grid column, so the rows line up the same way
          <span aria-hidden="true" className="w-4" />
        )}

        {/* The name, then the description as a muted second line (notes
            plan PR 6, design D7) */}
        <div className="min-w-0">
          <CardTitle className="truncate">
            <Link
              to="/settings/household/shelves/$shelfId"
              params={{ shelfId: shelf.id }}
              className="font-medium capitalize hover:underline truncate"
            >
              {displayName(shelf)}
            </Link>
          </CardTitle>
          <DescriptionLine text={shelf.description} />
        </div>
        <CardMetadata className="flex items-center gap-1">
          {shelf.type === 'filter' && (
            <SlidersVertical className="h-3 w-3 text-foreground-muted" />
          )}
          {shelf.type === 'selection' && (
            <SquareMousePointer className="h-3 w-3 text-foreground-muted" />
          )}
          {filterCount !== null && (
            <>
              <span>
                {t('settings.shelves.filterCount', { count: filterCount })}
              </span>
              {/* Muted `·` between metadata segments — same idiom as GroupCard */}
              <span className="text-foreground-muted">·</span>
            </>
          )}
          <span>{t('pantry.shelfCard.items', { count: itemCount })}</span>
        </CardMetadata>
        {/* Right side: delete */}
        {onDelete && (
          <DeleteButton
            trigger={<Trash2 className="h-4 w-4" />}
            buttonVariant="destructive-ghost"
            buttonSize="icon"
            buttonAriaLabel={t('settings.locations.deleteLabel', {
              name: displayName(shelf),
            })}
            dialogTitle={t('settings.shelves.deleteTitle', {
              name: displayName(shelf),
            })}
            dialogDescription={
              <>
                {t('settings.shelves.deleteDescription')}
                {/* Notes about this shelf go with it (notes design 10.6, G7) */}
                <NotesDeletedToo target={{ kind: 'shelf', id: shelf.id }} />
              </>
            }
            onDelete={onDelete}
          />
        )}
      </Card>
    </div>
  )
}

// ----- Main page -----

export function ShelfSettingsPage() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { goBack } = useAppNavigation('/settings')
  // A household member sees the shelves read-only (households H5 task F.5).
  const { canEditCatalog, roleKnown } = usePermissions()
  // Only once the role is known (`roleKnown`): while it loads, or when
  // `GetHousehold` failed, `canEditCatalog` is false for every role, and the
  // note would tell an owner they cannot edit.
  const showReadOnlyNote = roleKnown && !canEditCatalog
  const { data: shelves = [], isLoading: shelvesLoading } = useShelvesQuery()
  const { data: items = [], isLoading: itemsLoading } = useItems()
  const { data: recipes = [] } = useRecipes()
  const { data: tags = [] } = useTags()
  const createShelf = useCreateShelfMutation()
  const deleteShelf = useDeleteShelfMutation()
  const reorderShelves = useReorderShelvesMutation()

  const [activeId, setActiveId] = useState<string | null>(null)
  const [dialogOpen, setDialogOpen] = useState(false)

  // Split into user shelves (sortable) and virtual unsorted
  // `settingsShelfRows` (lib/entityListOrder.ts): the shelf page's switcher
  // lists the same rows in the same order
  const userShelves = settingsShelfRows(shelves)
  // The empty state shows when there is nothing to list: no shelf, and no
  // item, so the Unsorted row would only say "0 items". It waits until both
  // lists have loaded, so it never shows for a moment before the rows. In
  // every other case the virtual Unsorted row shows, as before.
  // docs/features/shelf/2026-12-03-bug-shelf-list-empty-state.md
  const showEmptyState =
    !shelvesLoading &&
    !itemsLoading &&
    userShelves.length === 0 &&
    items.length === 0
  const hasUnsorted = !showEmptyState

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

    const oldIndex = userShelves.findIndex((s) => s.id === active.id)
    const newIndex = userShelves.findIndex((s) => s.id === over.id)
    if (oldIndex === -1 || newIndex === -1) return

    const reordered = arrayMove(userShelves, oldIndex, newIndex)
    // Before, a failed reorder showed nothing
    reorderShelves.mutate(
      reordered.map((s) => s.id),
      {
        onError: (err) => showSaveError(err),
      },
    )
  }

  const handleDragCancel = () => {
    setActiveId(null)
  }

  // A failed create shows a toast and is passed on, so `AddShelfDialog`
  // stays open with what the user typed. Before, the dialog closed at once
  // and a failure showed nothing.
  const handleAddShelf = async (data: CreateShelfInput) => {
    try {
      // `data` holds the name, the names map (stored under the app
      // language, catalog names task F.2), the type and the filter
      await createShelf.mutateAsync({ ...data, order: shelves.length })
    } catch (err) {
      showSaveError(err)
      throw err
    }
  }

  const getItemCount = (shelf: Shelf): number => {
    if (shelf.type === 'selection') {
      return shelf.itemIds?.length ?? 0
    }

    // Filter shelf: count items matching filterConfig
    const { filterConfig } = shelf
    if (!filterConfig) return items.length

    return items.filter((item) =>
      matchesFilterConfig(item, filterConfig, recipes, tags),
    ).length
  }

  const getUnsortedCount = (): number => {
    if (!items || !shelves) return 0

    // Items in any selection shelf's itemIds
    const selectionItemIds = new Set<string>()
    for (const shelf of shelves) {
      if (shelf.type === 'selection' && shelf.itemIds) {
        for (const id of shelf.itemIds) selectionItemIds.add(id)
      }
    }

    // Items matched by any filter shelf
    const filterMatchedIds = new Set<string>()
    for (const shelf of shelves) {
      if (shelf.type === 'filter' && shelf.filterConfig) {
        for (const item of items) {
          if (matchesFilterConfig(item, shelf.filterConfig, recipes, tags)) {
            filterMatchedIds.add(item.id)
          }
        }
      }
    }

    return items.filter(
      (item) =>
        !selectionItemIds.has(item.id) && !filterMatchedIds.has(item.id),
    ).length
  }

  const activeShelf = activeId
    ? userShelves.find((s) => s.id === activeId)
    : null

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
        <Toolbar className="justify-between">
          <div className="flex items-center gap-2">
            {/* Mobile only: on desktop the household sidebar has Back (P1). */}
            <Button
              variant="neutral-ghost"
              size="icon"
              className="lg:hidden"
              aria-label={t('common.goBack')}
              onClick={goBack}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <h1>
              <HouseholdPageTitle current="/settings/household/shelves" />
            </h1>
          </div>
          {canEditCatalog && (
            <Button
              size="icon"
              className="lg:w-auto lg:px-3"
              aria-label={t('settings.shelves.addLabel')}
              onClick={() => setDialogOpen(true)}
            >
              <Plus />
              <span className="hidden lg:inline">{t('common.add')}</span>
            </Button>
          )}
        </Toolbar>

        <div className="overflow-y-auto [container-type:size] space-y-px pb-4">
          {/* Why there is no add, edit or delete (H5 task F.5) */}
          {/* The empty state carries the same text, so it is not shown twice */}
          {showReadOnlyNote && !showEmptyState && <ReadOnlyNote />}
          {showEmptyState ? (
            <EmptyState
              title={t('settings.shelves.empty.title')}
              description={
                !showReadOnlyNote
                  ? t('settings.shelves.empty.description')
                  : t('settings.catalogReadOnly')
              }
            />
          ) : (
            <SortableContext
              items={userShelves.map((s) => s.id)}
              strategy={verticalListSortingStrategy}
            >
              <p className="sr-only" id="shelf-dnd-instructions">
                {t('settings.shelves.dragInstructions')}
              </p>
              {userShelves.map((shelf) => (
                <SortableShelfRow
                  key={shelf.id}
                  shelf={shelf}
                  itemCount={getItemCount(shelf)}
                  {...(canEditCatalog && {
                    onDelete: async () => {
                      await deleteShelf.mutateAsync(shelf.id)
                    },
                  })}
                />
              ))}
            </SortableContext>
          )}

          {/* Virtual Unsorted row — last, non-draggable, non-deletable */}
          {hasUnsorted && (
            <Card className="grid grid-cols-[auto_1fr_auto] items-center gap-4 h-10 px-4 py-0">
              <Lock className="h-4 w-4 text-foreground-muted" />
              <CardTitle>{t('pantry.group.noShelf')}</CardTitle>
              <CardMetadata>
                {t('pantry.shelfCard.items', { count: getUnsortedCount() })}
              </CardMetadata>
            </Card>
          )}
        </div>
      </div>

      {/* Drag overlay */}
      <DragOverlay>
        {activeShelf && (
          <div className="flex items-center gap-2 px-3 py-2 bg-background-surface border border-border rounded-md shadow-lg opacity-dragging">
            <GripVertical className="h-4 w-4 text-foreground-muted" />
            <span className="text-sm font-medium capitalize">
              {displayName(activeShelf)}
            </span>
          </div>
        )}
      </DragOverlay>

      <AddShelfDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        onSubmit={handleAddShelf}
        isPending={createShelf.isPending}
      />
    </DndContext>
  )
}
