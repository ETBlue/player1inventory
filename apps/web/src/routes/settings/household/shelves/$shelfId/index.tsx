import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { DescriptionField } from '@/components/shared/DescriptionField'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { TopBarSaveButton } from '@/components/shared/TopBarSaveButton'
import { useDescriptionDraft } from '@/hooks/useDescriptionDraft'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useNameProposalFills } from '@/hooks/useNameProposalFills'
import { useNameProposals } from '@/hooks/useNameProposals'
import { usePermissions } from '@/hooks/usePermissions'
import { useRegisterSaveControl } from '@/hooks/useSaveControl'
import { useShelfLayout } from '@/hooks/useShelfLayout'
import {
  useDeleteShelfMutation,
  useShelfQuery,
  useUpdateShelfMutation,
} from '@/hooks/useShelves'
import { rowNames } from '@/lib/catalogNameRows'
import { hasAnyName, nameSave, sameNames } from '@/lib/nameField'
import { showSaveError } from '@/lib/saveError'
import { buildFilterConfig } from '@/lib/shelfUtils'
import { type LocalizedNames, normaliseNames, type Shelf } from '@/types'

export const Route = createFileRoute('/settings/household/shelves/$shelfId/')({
  component: ShelfInfoTab,
})

function ShelfInfoTab() {
  const { t } = useTranslation()
  const formId = useId()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { shelfId } = Route.useParams()
  const { data: shelf, isLoading } = useShelfQuery(shelfId)
  const updateShelf = useUpdateShelfMutation()
  const deleteShelf = useDeleteShelfMutation()
  const navigate = useNavigate()
  const { registerDirtyState, registerSaveControl, saveSlot } = useShelfLayout()
  // A household member sees this page read only (households H5 task F.5)
  const { canEditCatalog, roleKnown } = usePermissions()

  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>({})
  // The description (notes plan PR 6): saved with the name by the same Save,
  // part of the dirty check, Save off over 1000 characters. It follows the
  // stored text while there is no unsaved edit: the first load AND every
  // later refetch (review of #569; the name below still reads the row once)
  const description = useDescriptionDraft(shelf?.description)

  // Track whether the form has been initialized from shelf data
  const initializedRef = useRef(false)

  // Initialize state once when shelf first loads; skip on background refetches
  useEffect(() => {
    if (!shelf || initializedRef.current) return
    initializedRef.current = true
    setNames(rowNames(shelf))
  }, [shelf])

  // nameError — required only when no language has a name (decision D5)
  const nameError = hasAnyName(names) ? undefined : t('validation.required')

  // The names just saved, until the stored shelf shows them. The page stays
  // after Save (issue #540), and in cloud the shelf may be read again a
  // moment after the save resolves; without this, Save would be on again
  // for that moment. The same as the location page's `savedName`.
  const [savedNames, setSavedNames] = useState<LocalizedNames | null>(null)
  if (savedNames !== null && shelf && sameNames(rowNames(shelf), savedNames))
    setSavedNames(null)

  // The AI proposals of the shelf's empty languages, from the SAVED names
  // (catalog templates plan PR M2c; the template has no shelves). Not for a
  // household member. The system shelf has none (`missingNames` skips it)
  const proposalRow = useMemo(
    () =>
      shelf
        ? {
            id: shelf.id,
            type: shelf.type,
            names: savedNames ?? rowNames(shelf),
          }
        : undefined,
    [shelf, savedNames],
  )
  const nameProposals = useNameProposals({
    kind: 'shelf',
    row: proposalRow,
    enabled: canEditCatalog,
  })
  // A picked AI suggestion is saved through `applyNames` (plan PR M2c)
  const proposalFills = useNameProposalFills({
    kind: 'shelf',
    targetId: shelf?.id,
  })
  // The form lock covers the shelf write and `applyNames` after it: Save
  // keeps spinning until both are done (design guide, *Patterns › Forms*,
  // *While a save runs*). `isPending` stays as an extra guard
  const lock = useFormLock()
  const saving = updateShelf.isPending || lock.locked

  // isDirty — compare current state vs saved shelf data. Every language
  // counts, so a change in the fold alone is unsaved too.
  const isDirty = useMemo(() => {
    if (!shelf) return false
    return (
      !sameNames(names, savedNames ?? rowNames(shelf)) || description.changed
    )
  }, [names, shelf, savedNames, description.changed])

  // Notify parent layout of dirty state
  useEffect(() => {
    registerDirtyState(isDirty)
  }, [isDirty, registerDirtyState])

  const canSave =
    !!shelf &&
    canEditCatalog &&
    !nameError &&
    !description.tooLong &&
    isDirty &&
    !saving

  // The one save, for Save, Enter and the unsaved-changes dialog. Answers
  // whether it worked; a failure has shown its toast. It does not navigate:
  // after Save or Enter the page stays (design guide, *Save in the top bar*;
  // issue #540; before, Save went back), the dialog goes where the user
  // pressed (design 2026-11-25).
  const saveShelf = async (): Promise<boolean> => {
    if (!shelf || !canSave) return false
    return (await lock.run(() => writeShelf(shelf))) ?? false
  }

  const writeShelf = async (shelf: Shelf): Promise<boolean> => {
    const plan = proposalFills.plan({ names: normaliseNames(names) })
    const saved = nameSave(plan.maps.names, language)
    const descriptionSave = description.beginSave()
    let data: Parameters<typeof updateShelf.mutateAsync>[0]['data']
    if (shelf.type === 'filter') {
      data = {
        // The hook sends `saved.names` from `newNames` only
        ...saved,
        ...descriptionSave.patch,
        // The stored config, unchanged, through the one builder (shelf
        // consumable decision C21). A hand-made copy dropped the Consumable
        // rule, and in cloud the hook then sent `consumable: null`.
        filterConfig: buildFilterConfig(shelf.filterConfig, {}),
      }
    } else {
      data = { ...saved, ...descriptionSave.patch }
    }
    try {
      await updateShelf.mutateAsync({
        id: shelf.id,
        data,
        newNames: saved.names,
      })
    } catch (err) {
      // Before, a failed save showed nothing. The page stays, so the user
      // can try again.
      showSaveError(err)
      descriptionSave.revert()
      return false
    }
    // A picked AI suggestion is written by `applyNames`, as Approve on the
    // Missing names page writes it. It runs after the shelf write, which
    // left that language out. A failure leaves the name unsaved
    if (plan.fills.length > 0) {
      try {
        await proposalFills.apply(plan.fills)
      } catch (err) {
        showSaveError(err, { catalog: true })
        setSavedNames(saved.names)
        return false
      }
    }
    const full = normaliseNames(names)
    setSavedNames(full)
    setNames(full)
    return true
  }

  useRegisterSaveControl(registerSaveControl, canSave, saveShelf)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    void saveShelf()
  }

  if (isLoading) return <LoadingSpinner />
  if (!shelf) return null

  return (
    <FormLockProvider lock={lock}>
      <form
        id={formId}
        className="p-4 space-y-6 max-w-2xl mx-auto"
        onSubmit={handleSave}
      >
        {roleKnown && !canEditCatalog && (
          <ReadOnlyNote
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}
        {/* Name */}
        <LocalizedNameField
          id="shelf-name"
          label={t('common.nameLabel')}
          value={names}
          onChange={setNames}
          readOnly={!canEditCatalog}
          inputClassName="capitalize"
          error={nameError}
          // Kept: tests and E2E find the input by this name
          inputProps={{ 'aria-label': t('settings.shelves.namePlaceholder') }}
          proposals={nameProposals.names}
          onProposalPick={proposalFills.onPick('names')}
        />

        <DescriptionField
          id="shelf-description"
          value={description.value}
          onChange={description.setValue}
          readOnly={!canEditCatalog}
          // The read-only note above says who can change it
          readOnlyHint={false}
        />

        {/* Save (in the top bar) and Delete: not for a household member */}
        {canEditCatalog && (
          <>
            <TopBarSaveButton
              saveSlot={saveSlot}
              // `type="submit"` for this form: Save and Enter both run
              // `handleSave`. Enter needs a submit button tied to the form,
              // and this form has more than one text field (the fold)
              form={formId}
              disabled={!canSave}
              isLoading={lock.locked}
            />

            {/* Delete */}
            <DeleteButton
              trigger={
                <>
                  <Trash2 />
                  {t('settings.shelves.deleteButton')}
                </>
              }
              buttonClassName="mt-2 w-full"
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
              // Awaited, so `DeleteButton` sees a failure and says so
              onDelete={async () => {
                await deleteShelf.mutateAsync(shelf.id)
                navigate({ to: '/settings/household/shelves' })
              }}
            />
          </>
        )}
      </form>
    </FormLockProvider>
  )
}
