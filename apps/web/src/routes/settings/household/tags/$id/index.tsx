import { createFileRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { TagInfoForm } from '@/components/tag/TagInfoForm'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useTagLayout } from '@/hooks/useTagLayout'
import {
  useDeleteTag,
  useItemCountByTag,
  useTags,
  useTagsWithDepth,
  useTagTypes,
  useUpdateTag,
} from '@/hooks/useTags'
import { showSaveError } from '@/lib/saveError'
import { getTagAndDescendantIds } from '@/lib/tagUtils'
import type { Tag } from '@/types'

export const Route = createFileRoute('/settings/household/tags/$id/')({
  component: TagInfoTab,
})

function TagInfoTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const { data: tags = [] } = useTags()
  const { data: tagsWithDepth = [] } = useTagsWithDepth()
  const { data: tagTypes = [] } = useTagTypes()
  const tag = tags.find((tag) => tag.id === id)
  const updateTag = useUpdateTag()
  const { registerDirtyState, registerSaveControl, saveSlot } = useTagLayout()
  const { goBack } = useAppNavigation()
  const deleteTag = useDeleteTag()
  const { data: affectedItemCount = 0 } = useItemCountByTag(id)
  // A household member sees this page read only (households H5 task F.5)
  const {
    canEditCatalog,
    roleKnown,
    isLoading: rolesLoading,
  } = usePermissions()

  // Parent-delete dialog: open when deleting a tag that has children
  const [parentDeleteOpen, setParentDeleteOpen] = useState(false)

  // Build parent options: all tags with same typeId, excluding self and descendants
  const currentTypeId = tag?.typeId ?? ''
  const excludedIds = new Set(getTagAndDescendantIds(id, tags))
  const parentOptions = tagsWithDepth.filter(
    (t) => t.typeId === currentTypeId && !excludedIds.has(t.id),
  )

  // Child tags of the current tag — determines whether to show the cascade/orphan dialog
  const childTags = tags.filter(
    (t) => (t as Tag & { parentId?: string }).parentId === id,
  )
  const hasChildren = childTags.length > 0

  const handleDeletePress = () => {
    if (hasChildren) {
      setParentDeleteOpen(true)
    }
    // If no children, DeleteButton handles its own confirmation dialog → onDelete callback
  }

  const handleDeleteNoChildren = async () => {
    await deleteTag.mutateAsync({ id })
    goBack()
  }

  // The two choices of the "has child tags" dialog. It is not a
  // `DeleteButton`, so each catches its own failure. Before, a failed delete
  // was an unhandled rejection with nothing on screen.
  const deleteWithChildren = async (deleteChildren: boolean) => {
    try {
      await deleteTag.mutateAsync({ id, deleteChildren })
    } catch (err) {
      showSaveError(err, t('common.deleteFailed'))
      return
    }
    setParentDeleteOpen(false)
    goBack()
  }
  const handleDeleteCascade = () => deleteWithChildren(true)
  const handleDeleteOrphan = () => deleteWithChildren(false)

  // Don't render until we have both tag and tagTypes loaded
  // This prevents Radix Select from clearing the value when options aren't available yet
  if (!tag || tagTypes.length === 0) return null
  // Wait for the household role before the form mounts. The name field has
  // `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount: a form mounted
  // read-only while the role loads would never take the focus for an owner.
  // When the role cannot be read at all, `isLoading` is false and the form
  // shows read-only (the safe default), with no note (`roleKnown` is false).
  if (rolesLoading) return null

  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="space-y-4 max-w-2xl mx-auto">
        {roleKnown && !canEditCatalog && (
          <ReadOnlyNote
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}
        <TagInfoForm
          tag={tag}
          // Template names while typing; not for a household member (P.2)
          templateSuggestions={canEditCatalog}
          tagTypes={tagTypes}
          parentOptions={parentOptions}
          // The description is edited here (notes plan PR 6, design D6)
          showDescription
          onSave={(data) =>
            updateTag
              .mutateAsync({
                id: tag.id,
                // The whole names map: the form edited one language of it
                newNames: data.names,
                updates: {
                  ...data,
                  // Using type assertion: DB layer supports parentId even though
                  // shared Tag type doesn't declare it on updates shape
                  ...(data.parentId !== undefined
                    ? { parentId: data.parentId }
                    : { parentId: undefined }),
                } as Parameters<typeof updateTag.mutateAsync>[0]['updates'],
              })
              // A failed save shows a toast and keeps the page, so the
              // person can try again. Before, it was an unhandled rejection
              // with nothing on screen. The error is passed on so the form
              // marks the edit as unsaved again; the form catches it.
              .then(
                () => {},
                (err: unknown) => {
                  showSaveError(err)
                  throw err
                },
              )
          }
          // Save is in the top bar, and the page stays after it (design
          // guide, *Save in the top bar*; issue #540). Before, Save was at
          // the end of the form and went back. The unsaved-changes dialog's
          // Save still goes where the user pressed (design 2026-11-25).
          saveSlot={saveSlot}
          onSaveControlChange={registerSaveControl}
          isPending={updateTag.isPending}
          onDirtyChange={registerDirtyState}
          readOnly={!canEditCatalog}
        />

        {!canEditCatalog ? null : hasChildren ? (
          <>
            <div className="max-w-2xl mx-auto">
              <Button
                type="button"
                variant="destructive-ghost"
                className="w-full"
                onClick={handleDeletePress}
              >
                <Trash2 />
                {t('common.delete')}
              </Button>
            </div>
            <AlertDialog
              open={parentDeleteOpen}
              onOpenChange={(open) => {
                // Reset to closed on dismiss — always starts fresh
                if (!open) setParentDeleteOpen(false)
              }}
            >
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>
                    {t('settings.tags.tag.deleteParentTitle')}
                  </AlertDialogTitle>
                </AlertDialogHeader>
                <AlertDialogDescription>
                  {t('settings.tags.tag.deleteParentDescription')}
                </AlertDialogDescription>
                <AlertDialogFooter>
                  <AlertDialogCancel>{t('common.cancel')}</AlertDialogCancel>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <AlertDialogAction
                      variant="neutral-outline"
                      onClick={handleDeleteOrphan}
                    >
                      <Trash2 />
                      {t('settings.tags.tag.deleteParentOrphan')}
                    </AlertDialogAction>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={handleDeleteCascade}
                    >
                      <Trash2 />
                      {t('settings.tags.tag.deleteParentCascade')}
                    </AlertDialogAction>
                  </div>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : (
          <div className="max-w-2xl mx-auto">
            <DeleteButton
              trigger={
                <>
                  <Trash2 />
                  {t('common.delete')}
                </>
              }
              dialogTitle={t('settings.tags.tag.deleteTitle')}
              buttonClassName="w-full"
              dialogDescription={
                affectedItemCount > 0
                  ? t('settings.tags.tag.deleteWithItems', {
                      name: displayName(tag),
                      count: affectedItemCount,
                    })
                  : t('settings.tags.tag.deleteNoItems', {
                      name: displayName(tag),
                    })
              }
              onDelete={handleDeleteNoChildren}
            />
          </div>
        )}
      </div>
    </div>
  )
}
