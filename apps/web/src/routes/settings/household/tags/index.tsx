import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useDroppable,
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
import {
  createFileRoute,
  Link,
  useNavigate,
  useRouterState,
} from '@tanstack/react-router'
import { ArrowLeft, Eye, Pencil, Plus, Tags, Trash2, X } from 'lucide-react'
import { type KeyboardEvent, useEffect, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { HouseholdPageTitle } from '@/components/household/HouseholdPageTitle'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { DescriptionLine } from '@/components/shared/DescriptionLine'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Toolbar } from '@/components/shared/Toolbar'
import { EditTagTypeDialog } from '@/components/tag/EditTagTypeDialog'
import { TagBadge } from '@/components/tag/TagBadge'
import { TagInfoForm } from '@/components/tag/TagInfoForm'
import { TagTypeInfoForm } from '@/components/tag/TagTypeInfoForm'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogMain,
  DialogTitle,
} from '@/components/ui/dialog'
import { migrateTagColorsToTypes, migrateTagColorTints } from '@/db/operations'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import {
  useCreateTag,
  useCreateTagType,
  useDeleteTag,
  useDeleteTagType,
  useItemCountsByTag,
  useTags,
  useTagsWithDepth,
  useTagTypes,
  useUpdateTag,
  useUpdateTagType,
} from '@/hooks/useTags'
import { tagListGroups } from '@/lib/entityListOrder'
import { showSaveError } from '@/lib/saveError'
import { type Tag, TagColor, type TagType } from '@/types/index'

type TagWithDepth = Tag & { depth: number }

export const Route = createFileRoute('/settings/household/tags/')({
  component: TagSettings,
})

const TAG_COLOR_BORDER: Record<TagColor, string> = {
  orange: 'border-tag-orange-accessory',
  brown: 'border-tag-brown-accessory',
  green: 'border-tag-green-accessory',
  teal: 'border-tag-teal-accessory',
  cyan: 'border-tag-cyan-accessory',
  blue: 'border-tag-blue-accessory',
  indigo: 'border-tag-indigo-accessory',
  purple: 'border-tag-purple-accessory',
  pink: 'border-tag-pink-accessory',
  rose: 'border-tag-rose-accessory',
}

const TAG_COLOR_TEXT: Record<TagColor, string> = {
  orange: 'text-tag-orange-foreground',
  brown: 'text-tag-brown-foreground',
  green: 'text-tag-green-foreground',
  teal: 'text-tag-teal-foreground',
  cyan: 'text-tag-cyan-foreground',
  blue: 'text-tag-blue-foreground',
  indigo: 'text-tag-indigo-foreground',
  purple: 'text-tag-purple-foreground',
  pink: 'text-tag-pink-foreground',
  rose: 'text-tag-rose-foreground',
}

function DraggableTagBadge({
  tag,
  tagType,
  depth,
  itemCount,
  instructionsId,
  onDelete,
}: {
  tag: Tag
  tagType: TagType
  depth: number
  /**
   * From the page's one `useItemCountsByTag` read. Passed to `TagBadge` as
   * `count`, so the badge sends no `ItemCountByTag` of its own.
   */
  itemCount: number
  /** The id of the drag instructions of this tag type card. */
  instructionsId: string
  /** Left out for a read-only household member: no delete, and no drag. */
  onDelete?: (() => void | Promise<void>) | undefined
}) {
  const { t } = useTranslation()
  const displayName = useDisplayName()

  // TODO: Limit drag-and-drop to same-parent groups in a future iteration.
  // For now, drag-and-drop is disabled for child tags (depth >= 1) to avoid
  // ambiguous re-parenting behavior when dragging across type cards.
  // A read-only household member (no `onDelete`, H5 task F.5) cannot move a
  // tag to another type either.
  const isDragDisabled = depth >= 1 || !onDelete

  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: tag.id,
    disabled: isDragDisabled,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
    touchAction: 'none',
  }

  const navigate = useNavigate()

  const openTagPage = () => {
    navigate({
      to: '/settings/household/tags/$id',
      params: { id: tag.id },
    })
  }

  // dnd-kit's listeners, with Enter taken first (see the keyboard note below).
  // The handler sits inside the spread object, the same way dnd-kit's own
  // handlers do. dnd-kit's `attributes` give the wrapper role="button" and
  // tabIndex 0.
  const dragListeners = {
    ...listeners,
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === 'Enter' && !isDragging) {
        event.preventDefault()
        if (!event.repeat) openTagPage()
        return
      }
      listeners?.onKeyDown?.(event)
    },
  }

  // Note: Drag listeners and attributes are scoped to the TagBadge wrapper only,
  // so that the DeleteButton is a sibling (not nested inside an interactive element).
  // This avoids the nested-interactive a11y violation while preserving drag behavior.
  // The outer div is a plain layout container (setNodeRef + style) with no ARIA role.
  // The 8px activation distance (set in sensors) ensures that:
  // - Short pointer movements (< 8px) trigger click navigation
  // - Longer movements (≥ 8px) trigger drag-and-drop
  // This allows both click-to-navigate and drag-to-move behaviors to coexist.
  //
  // Keyboard (a11y sweep, docs/global/bugs/2026-12-03-bug-a11y-keyboard-sweep.md):
  // - A tag that can be dragged: Enter opens the tag page, Space picks it up.
  //   dnd-kit's keyboard sensor starts a drag on Enter AND Space, so Enter is
  //   taken here first and never reaches dnd-kit. While a drag runs, Enter is
  //   passed on, so it still drops the tag.
  // - A tag that cannot be dragged (a household member, or a child tag): a
  //   real link, so it takes the focus and Enter opens the page.
  return (
    <div
      ref={setNodeRef}
      style={{ ...style, marginLeft: depth * 16 }}
      className="relative flex items-center"
    >
      {Array.from({ length: depth }, (_, i) => i * 16 + 8).map((leftPx) => (
        <div
          key={`connector-at-${leftPx}px`}
          className="border-r border-accessory-default absolute"
          style={{
            right: 'auto',
            top: '-14px',
            bottom: '10px',
            left: `-${leftPx}px`,
          }}
        />
      ))}
      {depth > 0 && (
        <div className="absolute w-2 h-px bg-accessory-default -left-2" />
      )}
      {isDragDisabled ? (
        <Link
          to="/settings/household/tags/$id"
          params={{ id: tag.id }}
          className="inline-flex rounded-full"
        >
          <TagBadge
            tag={tag}
            tagType={tagType}
            count={itemCount}
            className={`z-10 rounded-tr-none rounded-br-none cursor-pointer`}
          />
        </Link>
      ) : (
        <div
          className="inline-flex"
          {...attributes}
          aria-describedby={instructionsId}
          {...dragListeners}
        >
          <TagBadge
            tag={tag}
            tagType={tagType}
            count={itemCount}
            className={`z-10 rounded-tr-none rounded-br-none`}
            onClick={openTagPage}
          />
        </div>
      )}
      {onDelete && (
        <DeleteButton
          trigger={<X />}
          buttonVariant="neutral-outline"
          buttonSize="icon-xs"
          buttonAriaLabel={t('settings.tags.tag.deleteAriaLabel', {
            name: displayName(tag),
          })}
          buttonClassName={`h-5 rounded-full rounded-tl-none rounded-bl-none -ml-px ${TAG_COLOR_BORDER[tagType.color ?? TagColor.blue]} ${TAG_COLOR_TEXT[tagType.color ?? TagColor.blue]}`}
          dialogTitle={t('settings.tags.tag.deleteTitle')}
          dialogDescription={
            itemCount > 0
              ? t('settings.tags.tag.deleteWithItems', {
                  name: displayName(tag),
                  count: itemCount,
                })
              : t('settings.tags.tag.deleteNoItems', { name: displayName(tag) })
          }
          onDelete={onDelete}
        />
      )}
    </div>
  )
}

function DroppableTagTypeCard({
  tagType,
  sortedTypeTags,
  tagCount,
  itemCounts,
  onEdit,
  onView,
  onDelete,
  onAddTag,
  onDeleteTag,
}: {
  tagType: TagType
  sortedTypeTags: TagWithDepth[]
  tagCount: number
  /** Every tag's direct item count; a tag not in the map has 0. */
  itemCounts: ReadonlyMap<string, number>
  /**
   * The four handlers are left out together for a read-only household member
   * (households H5 task F.5): the card then shows no edit, delete or "New
   * tag" control, and its tags cannot be deleted or dragged.
   */
  onEdit?: () => void
  /**
   * Instead of `onEdit`, for a household member: open the tag type read only
   * (design guide, *Read only, never hidden*, 2026-12-09). A tag type has no
   * page of its own, so without it the member read the description only as
   * one cut-off line.
   */
  onView?: () => void
  onDelete?: () => void | Promise<void>
  onAddTag?: () => void
  onDeleteTag?: (tagId: string) => void | Promise<void>
}) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  // One id per card: every tag type card has its own instructions, and a
  // fixed id was repeated once per card
  const instructionsId = useId()
  const { setNodeRef } = useDroppable({
    id: tagType.id,
  })

  const tagTypeColor = tagType.color || TagColor.blue

  return (
    <Card key={tagType.id} className="relative">
      <div
        className={`absolute left-0 top-0 bottom-0 w-1 bg-${tagTypeColor}`}
      />
      <CardHeader className="mb-1 -mt-1">
        <div className="flex items-center gap-1">
          <CardTitle className="capitalize flex items-center gap-2">
            <Tags className="h-4 w-4 text-foreground-muted" />
            <h2>{displayName(tagType)}</h2>
          </CardTitle>
          <div className="flex-1" />
          {onEdit && (
            <Button
              variant="neutral-ghost"
              size="icon"
              className="lg:w-auto lg:px-3"
              // Below `lg` the text is hidden, so the button needs its own
              // name. It names the tag type, like View (2026-12-09)
              aria-label={t('settings.tags.tagType.editLabel', {
                name: displayName(tagType),
              })}
              onClick={onEdit}
            >
              <Pencil />
              <span className="hidden lg:inline">{t('common.edit')}</span>
            </Button>
          )}
          {onView && (
            <Button
              variant="neutral-ghost"
              size="icon"
              className="lg:w-auto lg:px-3"
              aria-label={t('settings.tags.tagType.viewLabel', {
                name: displayName(tagType),
              })}
              onClick={onView}
            >
              <Eye />
              <span className="hidden lg:inline">
                {t('settings.tags.tagType.viewButton')}
              </span>
            </Button>
          )}
          {onDelete && (
            <DeleteButton
              trigger={<Trash2 />}
              buttonVariant="destructive-ghost"
              buttonSize="icon"
              buttonAriaLabel={t('settings.tags.tagType.deleteLabel', {
                name: displayName(tagType),
              })}
              dialogTitle={t('settings.tags.tagType.deleteTitle')}
              dialogDescription={
                tagCount > 0
                  ? t('settings.tags.tagType.deleteWithTags', {
                      name: displayName(tagType),
                      count: tagCount,
                    })
                  : t('settings.tags.tagType.deleteNoTags', {
                      name: displayName(tagType),
                    })
              }
              onDelete={onDelete}
            />
          )}
        </div>
        {/* The tag type's description, a muted line under its heading
            (notes plan PR 6, design D7). Tags are badges and show none. */}
        <DescriptionLine text={tagType.description} className="pl-6" />
      </CardHeader>
      <CardContent ref={setNodeRef} className="pl-6">
        <p className="sr-only" id={instructionsId}>
          {t('settings.tags.dragInstructions')}
        </p>
        <SortableContext
          items={sortedTypeTags.map((tag) => tag.id)}
          strategy={verticalListSortingStrategy}
        >
          <div className="space-y-1">
            {sortedTypeTags.map((tag) => (
              <DraggableTagBadge
                key={tag.id}
                tag={tag}
                tagType={tagType}
                depth={tag.depth}
                itemCount={itemCounts.get(tag.id) ?? 0}
                instructionsId={instructionsId}
                onDelete={onDeleteTag ? () => onDeleteTag(tag.id) : undefined}
              />
            ))}
            {onAddTag && (
              <Button
                variant="neutral-ghost"
                size="xs"
                onClick={onAddTag}
                className="self-start"
              >
                <Plus className="h-3 w-3" />
                {t('settings.tags.tag.newButton')}
              </Button>
            )}
          </div>
        </SortableContext>
      </CardContent>
    </Card>
  )
}

export function TagSettings() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { goBack } = useAppNavigation('/settings')
  const { data: tagTypes = [] } = useTagTypes()
  const { data: tags = [], isLoading } = useTags()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  // One read for every badge on the page (was one ItemCountByTag per tag)
  const { data: itemCounts } = useItemCountsByTag()
  // A household member sees the tags read-only (households H5 task F.5).
  const { canEditCatalog, roleKnown } = usePermissions()
  // Only once the role is known (`roleKnown`): while it loads, or when
  // `GetHousehold` failed, `canEditCatalog` is false for every role, and the
  // note would tell an owner they cannot edit.
  const showReadOnlyNote = roleKnown && !canEditCatalog

  // Scroll restoration: save on unmount, restore after data loads
  const currentUrl = useRouterState({
    select: (s) => s.location.pathname + (s.location.searchStr ?? ''),
  })
  const scrollRef = useRef<HTMLDivElement>(null)
  const { restoreScroll } = useScrollRestoration(currentUrl, scrollRef)
  useEffect(() => {
    if (!isLoading) restoreScroll()
  }, [isLoading, restoreScroll])
  const createTagType = useCreateTagType()
  const updateTagType = useUpdateTagType()
  const deleteTagType = useDeleteTagType()
  const createTag = useCreateTag()
  const updateTag = useUpdateTag()
  const deleteTag = useDeleteTag()

  const [newTagTypeDialog, setNewTagTypeDialog] = useState(false)
  const [addTagDialog, setAddTagDialog] = useState<string | null>(null)
  // The dialog footers the forms' Save goes into
  const [newTagTypeFooter, setNewTagTypeFooter] = useState<HTMLElement | null>(
    null,
  )
  const [addTagFooter, setAddTagFooter] = useState<HTMLElement | null>(null)
  // One lock for each of the two dialogs: it goes around the `Dialog`, so
  // Escape, the close button and Cancel lock with the fields
  const newTagTypeLock = useFormLock()
  const addTagLock = useFormLock()
  const [editTagType, setEditTagType] = useState<TagType | null>(null)

  // Drag and drop state
  const [activeTag, setActiveTag] = useState<{
    id: string
    typeId: string
  } | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8,
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250,
        tolerance: 5,
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  )

  // Run migration on mount
  useEffect(() => {
    migrateTagColorsToTypes()
    migrateTagColorTints()
  }, [])

  // Awaited, so `DeleteButton` sees a failure and says so
  const handleDeleteTag = async (tagId: string) => {
    await deleteTag.mutateAsync({ id: tagId })
  }

  const handleDragStart = (event: DragEndEvent) => {
    const tagId = event.active.id as string
    const tag = tags.find((tag) => tag.id === tagId)
    if (tag) {
      setActiveTag({ id: tag.id, typeId: tag.typeId })
    }
  }

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    setActiveTag(null)

    if (!over || active.id === over.id) return

    const tagId = active.id as string
    let newTypeId = over.id as string

    // If dropped on another tag (not a type card), get that tag's typeId
    const droppedOnTag = tags.find((tag) => tag.id === newTypeId)
    if (droppedOnTag) {
      newTypeId = droppedOnTag.typeId
    }

    const tag = tags.find((tag) => tag.id === tagId)

    if (!tag || tag.typeId === newTypeId) return

    const previousTypeId = tag.typeId
    const newType = tagTypes.find((type) => type.id === newTypeId)

    updateTag.mutate(
      { id: tagId, updates: { typeId: newTypeId } },
      {
        onError: () => {
          toast.error(t('settings.tags.toast.moveFailed'))
        },
      },
    )

    if (newType) {
      toast(
        t('settings.tags.toast.moveSuccess', {
          name: displayName(tag),
          newType: displayName(newType),
        }),
        {
          duration: 5000,
          action: {
            label: t('settings.tags.toast.undo'),
            onClick: () => {
              updateTag.mutate(
                {
                  id: tagId,
                  updates: { typeId: previousTypeId },
                },
                {
                  onError: () => {
                    toast.error(t('settings.tags.toast.undoFailed'))
                  },
                },
              )
            },
          },
        },
      )
    }
  }

  const handleDragCancel = () => {
    setActiveTag(null)
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
    >
      <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
        <Toolbar>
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
          <h1 className="">
            <HouseholdPageTitle current="/settings/household/tags" />
          </h1>
          <div className="flex-1" />
          {canEditCatalog && (
            <Button
              size="icon"
              className="lg:w-auto lg:px-3"
              icon={<Plus />}
              aria-label={t('settings.tags.newTagType')}
              onClick={() => setNewTagTypeDialog(true)}
            >
              <span className="hidden lg:inline">
                {t('settings.tags.newTagType')}
              </span>
            </Button>
          )}
        </Toolbar>
        <div
          ref={scrollRef}
          className="overflow-y-auto [container-type:size] space-y-px pb-4"
        >
          {/* Why there is no add, edit or delete (H5 task F.5) */}
          {/* Also on an empty page: a member has no New Tag Type button, so
              the note is the only thing that says why */}
          {showReadOnlyNote && <ReadOnlyNote />}
          {/* The types by name, each with its tags depth-first
              (`tagListGroups`, lib/entityListOrder.ts). The tag page's
              switcher lists the same groups in the same order. */}
          {tagListGroups(tagTypes, tags, language).map(
            ({ tagType, tags: sortedTypeTags, tagCount }) => {
              return (
                <DroppableTagTypeCard
                  key={tagType.id}
                  tagType={tagType}
                  sortedTypeTags={sortedTypeTags}
                  tagCount={tagCount}
                  itemCounts={itemCounts}
                  // Only once the role is known, so an owner never sees
                  // View for a moment while the role loads
                  {...(showReadOnlyNote && {
                    onView: () => setEditTagType(tagType),
                  })}
                  {...(canEditCatalog && {
                    onEdit: () => setEditTagType(tagType),
                    onDelete: async () => {
                      await deleteTagType.mutateAsync(tagType.id)
                    },
                    onAddTag: () => setAddTagDialog(tagType.id),
                    onDeleteTag: handleDeleteTag,
                  })}
                />
              )
            },
          )}
        </div>
      </div>
      {/* New Tag Type Dialog */}
      <FormLockProvider lock={newTagTypeLock}>
        <Dialog open={newTagTypeDialog} onOpenChange={setNewTagTypeDialog}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('settings.tags.newTagType')}</DialogTitle>
            </DialogHeader>
            <DialogMain>
              <TagTypeInfoForm
                // Template names while typing; not for a household member (P.2)
                templateSuggestions={canEditCatalog}
                onSave={(data) => {
                  // `data` is `{ name, names, color }`. The map comes from the
                  // field, so the typed name is stored under the app language
                  // (catalog names task F.2, owner decision 2026-12-01), not
                  // guessed from the text.
                  // The dialog stays open with the name when it fails. The form
                  // closes it (`onSaved`) after the whole save worked.
                  return createTagType.mutateAsync(data).then(
                    () => {},
                    // The dialog stays open with the name. Before, a failed
                    // save showed nothing.
                    (err: unknown) => {
                      showSaveError(err)
                      throw err
                    },
                  )
                }}
                onSaved={() => setNewTagTypeDialog(false)}
                lock={newTagTypeLock}
                isPending={createTagType.isPending}
                // Save goes into the footer, after Cancel (design guide,
                // *Components › Dialog*)
                footerSlot={newTagTypeFooter}
              />
            </DialogMain>
            <DialogFooter>
              <Button
                type="button"
                variant="neutral-outline"
                onClick={() => setNewTagTypeDialog(false)}
              >
                {t('common.cancel')}
              </Button>
              <div ref={setNewTagTypeFooter} className="contents" />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </FormLockProvider>

      {/* Add Tag Dialog — uses TagInfoForm with typeReadonly so type is pre-set */}
      <FormLockProvider lock={addTagLock}>
        <Dialog
          open={!!addTagDialog}
          onOpenChange={(open) => {
            if (!open) setAddTagDialog(null)
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t('settings.tags.tag.addTitle')}</DialogTitle>
            </DialogHeader>
            <DialogMain>
              {addTagDialog && (
                <TagInfoForm
                  key={addTagDialog}
                  tag={{ id: '', name: '', typeId: addTagDialog }}
                  tagTypes={tagTypes}
                  parentOptions={tagsWithDepth.filter(
                    (t) => t.typeId === addTagDialog,
                  )}
                  typeReadonly={true}
                  lock={addTagLock}
                  fold={false}
                  // Template names while typing; not for a household member (P.2)
                  templateSuggestions={canEditCatalog}
                  // The dialog closes only once the tag is saved. Before, it
                  // closed at once and a failed save lost the name with no
                  // message. The error is passed on so `TagInfoForm` marks the
                  // edit as unsaved again; the form catches it.
                  onSave={(data) =>
                    createTag
                      // `data` holds the name, the map (stored under the app
                      // language, catalog names F.2), the type and the parent
                      .mutateAsync(data)
                      .then(
                        () => {},
                        (err: unknown) => {
                          showSaveError(err)
                          throw err
                        },
                      )
                  }
                  // Closes after the whole save worked (the picked name too)
                  onSaved={() => setAddTagDialog(null)}
                  isPending={createTag.isPending}
                  // Save goes into the footer, after Cancel (design guide,
                  // *Components › Dialog*). Until 2026-12-09 it was a
                  // full-width Save in the form, with no Cancel
                  footerSlot={addTagFooter}
                />
              )}
            </DialogMain>
            <DialogFooter>
              <Button
                type="button"
                variant="neutral-outline"
                onClick={() => setAddTagDialog(null)}
              >
                {t('common.cancel')}
              </Button>
              <div ref={setAddTagFooter} className="contents" />
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </FormLockProvider>

      {/* Edit TagType Dialog */}
      <EditTagTypeDialog
        tagType={editTagType}
        // A household member opens it with View: read only, only Close
        readOnly={!canEditCatalog}
        // Template names while typing; not for a household member (P.2)
        templateSuggestions={canEditCatalog}
        onSave={(data) =>
          updateTagType
            // The whole names map: the form edited one language of it
            .mutateAsync({
              id: editTagType?.id ?? '',
              updates: data,
              newNames: data.names,
            })
            // A failed save shows a toast, and the error is passed on so
            // the form puts the description back as unsaved (review of
            // #569); the form catches it
            .then(
              () => {},
              (err: unknown) => {
                showSaveError(err)
                throw err
              },
            )
        }
        onClose={() => setEditTagType(null)}
        isPending={updateTagType.isPending}
      />

      {/* Drag Overlay - shows preview of tag being dragged */}
      <DragOverlay>
        {activeTag &&
          (() => {
            const tag = tags.find((tag) => tag.id === activeTag.id)
            const tagType = tagTypes.find((tt) => tt.id === activeTag.typeId)
            return tag && tagType ? (
              <TagBadge
                tag={tag}
                tagType={tagType}
                count={itemCounts.get(tag.id) ?? 0}
              />
            ) : null
          })()}
      </DragOverlay>
    </DndContext>
  )
}
