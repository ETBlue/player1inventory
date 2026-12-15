import { createFileRoute } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { AddNameDialog } from '@/components/shared/AddNameDialog'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { TagTypeSection } from '@/components/tag/TagTypeSection'
import { Button } from '@/components/ui/button'
import {
  useCreateTag,
  useCreateTagType,
  useItem,
  useTags,
  useTagTypes,
  useUpdateItem,
} from '@/hooks'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useRelationDraft } from '@/hooks/useRelationDraft'
import { useRelationTabSave } from '@/hooks/useRelationTabSave'
import { sortRowsByName } from '@/lib/catalogNameRows'
import { namesForCreate } from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import type { LocalizedNames } from '@/types'

export const Route = createFileRoute('/items/$id/tags')({
  component: TagsTab,
})

function TagsTab() {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const { id } = Route.useParams()
  const { data: item } = useItem(id)
  const updateItem = useUpdateItem()
  // A household member sees what is assigned and cannot change it
  // (households H5 task F.5): presses do nothing, the badges are
  // aria-disabled, and there is no "New …" button and no Save.
  const { canEditCatalog } = usePermissions()
  const { data: tagTypes = [] } = useTagTypes()
  const { data: allTags } = useTags()
  const [addTagDialog, setAddTagDialog] = useState<string | null>(null)
  const [newTagName, setNewTagName] = useState('')
  const createTag = useCreateTag()
  const [newTagTypeOpen, setNewTagTypeOpen] = useState(false)
  const [newTagTypeName, setNewTagTypeName] = useState('')
  // Each dialog's whole name map once a template was picked (`{}` before
  // one; template fill form task F.7). `AddNameDialog` edits it after a
  // pick, and the create sends it (`namesForCreate`).
  const [newTagNames, setNewTagNames] = useState<LocalizedNames>({})
  const [newTagTypeNames, setNewTagTypeNames] = useState<LocalizedNames>({})
  const createTagType = useCreateTagType()
  // A press changes only the screen; the top bar Save writes the list (item
  // relations Save, design
  // `docs/features/items/2026-11-27-item-relations-save-design.md`). The
  // draft replaces the issue #402 state (`assigningTagIds`) and the press
  // spinner (`loadingTagId`): a new tag goes into the draft the moment it is
  // created, so it shows as selected through the same rule as a press.
  const draft = useRelationDraft(
    item?.tagIds ?? [],
    allTags?.map((tag) => tag.id),
    { canEdit: canEditCatalog },
  )
  // The form lock (design guide, *Patterns › Forms*, *While a save runs*):
  // from the press of Save, the badges, "New …" and Save are off (owner,
  // 2026-12-15). `isPending` stays as an extra guard; the lock starts the
  // moment Save is pressed. Back, the page tabs and the sidebar are not part
  // of the form (owner, design D2).
  const lock = useFormLock()
  const saving = lock.locked || updateItem.isPending

  // A second press while the lock runs is refused: `undefined`, not saved
  const save = async (): Promise<boolean> => (await lock.run(write)) ?? false

  const write = async (): Promise<boolean> => {
    if (!item) return false
    // The list on screen now. Kept, so the end of the Save takes out of the
    // draft only what was sent. (Since the form lock no row can be created
    // while the Save runs; `reset(sent)` is kept as the safe rule.)
    const sent = draft.shown
    try {
      // Cloud: a tag list is configuration, so no location is resolved and
      // this works in a household with no location
      await updateItem.mutateAsync({ id, updates: { tagIds: sent } })
    } catch (err) {
      // The draft stays, so the person can press Save again
      showSaveError(err, { catalog: true })
      return false
    }
    // The item already has the saved list here: local `mutateAsync` waits
    // for the refetch, and Apollo writes the answer to its cache first. So
    // emptying the draft does not flicker the badges back.
    draft.reset(sent)
    toast.success(t('items.detail.saved'))
    return true
  }

  const { canSave, saveSlot } = useRelationTabSave({
    dirty: draft.dirty,
    isPending: saving,
    canEdit: canEditCatalog,
    save,
  })

  const handleAddTag = async () => {
    if (!addTagDialog || !newTagName.trim()) return
    let newTag: Awaited<ReturnType<typeof createTag.mutateAsync>>
    try {
      newTag = await createTag.mutateAsync({
        name: newTagName.trim(),
        // Stored under the app language, not guessed from the text
        // (catalog names, plan task F.2)
        names: namesForCreate(newTagName, language, newTagNames),
        typeId: addTagDialog,
      })
    } catch (err) {
      // The dialog stays open with the name, so the user can try again.
      // Before, this was an unhandled rejection with nothing on screen.
      showSaveError(err, { catalog: true })
      return
    }
    setNewTagName('')
    setNewTagNames({})
    setAddTagDialog(null)
    // The tag is created at once (owner answer 1A), but only Save gives it
    // to the item. Until then it is shown as selected. Discard keeps the
    // tag, not assigned.
    if (newTag?.id) draft.add(newTag.id)
  }

  const toggleTag = (tagId: string) => {
    if (!item || !canEditCatalog || saving) return
    draft.press(tagId)
  }

  if (!item) return null

  return (
    // The lock reaches every part inside, also the portalled Save
    <FormLockProvider lock={lock}>
      <div className="p-4 space-y-6 max-w-2xl mx-auto">
        <TopBarSaveButton
          saveSlot={saveSlot}
          onClick={save}
          disabled={!canSave}
          isLoading={saving}
        />
        {tagTypes.length === 0 ? (
          <div className="flex flex-col items-center gap-4">
            <EmptyState
              title={t('items.tags.empty.title')}
              description={t('items.tags.empty.description')}
            />
            {canEditCatalog && (
              <Button
                variant="neutral-outline"
                onClick={() => setNewTagTypeOpen(true)}
              >
                {t('items.tags.newTagType.button')}
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {sortRowsByName(tagTypes, language).map((tagType, index) => (
              <TagTypeSection
                key={tagType.id}
                tagType={tagType}
                // The first tag type has nothing above it: no line
                lineAbove={index > 0}
                shownIds={draft.shown}
                onToggle={toggleTag}
                onAddTag={canEditCatalog ? setAddTagDialog : undefined}
                readOnly={!canEditCatalog}
                saving={saving}
              />
            ))}
            {draft.shown.length === 0 && (
              <EmptyState
                title={t('items.tags.assignEmpty.title')}
                description={t('items.tags.assignEmpty.description')}
              />
            )}
          </div>
        )}
        <AddNameDialog
          open={!!addTagDialog}
          title={t('items.tags.newTag.dialogTitle')}
          submitLabel={t('items.tags.newTag.submitLabel')}
          name={newTagName}
          placeholder={t('items.tags.newTag.placeholder')}
          inputClassName="capitalize"
          isPending={createTag.isPending}
          onNameChange={setNewTagName}
          onAdd={handleAddTag}
          // Template names while typing; not for a household member (P.2)
          templateSuggestions={
            canEditCatalog
              ? {
                  kind: 'tag',
                  names: newTagNames,
                  onNamesChange: setNewTagNames,
                }
              : undefined
          }
          onClose={() => {
            setNewTagNames({})
            setAddTagDialog(null)
          }}
        />
        <AddNameDialog
          open={newTagTypeOpen}
          title={t('items.tags.newTagType.dialogTitle')}
          submitLabel={t('common.add')}
          name={newTagTypeName}
          inputClassName="capitalize"
          isPending={createTagType.isPending}
          onNameChange={setNewTagTypeName}
          templateSuggestions={
            canEditCatalog
              ? {
                  kind: 'tagType',
                  names: newTagTypeNames,
                  onNamesChange: setNewTagTypeNames,
                }
              : undefined
          }
          onAdd={async () => {
            if (!newTagTypeName.trim()) return
            try {
              await createTagType.mutateAsync({
                name: newTagTypeName.trim(),
                // Stored under the app language (catalog names, plan task F.2)
                names: namesForCreate(
                  newTagTypeName,
                  language,
                  newTagTypeNames,
                ),
              })
            } catch (err) {
              // The dialog stays open with the name, so the user can try again
              showSaveError(err, { catalog: true })
              return
            }
            setNewTagTypeName('')
            setNewTagTypeNames({})
            setNewTagTypeOpen(false)
          }}
          onClose={() => {
            setNewTagTypeName('')
            setNewTagTypeNames({})
            setNewTagTypeOpen(false)
          }}
        />
      </div>
    </FormLockProvider>
  )
}
