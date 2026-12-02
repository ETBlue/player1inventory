import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { LocalizedNameField } from '@/components/shared/LocalizedNameField'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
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
import type { LocalizedNames } from '@/types'

export const Route = createFileRoute('/settings/household/shelves/$shelfId/')({
  component: ShelfInfoTab,
})

function ShelfInfoTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { shelfId } = Route.useParams()
  const { data: shelf, isLoading } = useShelfQuery(shelfId)
  const updateShelf = useUpdateShelfMutation()
  const deleteShelf = useDeleteShelfMutation()
  const { goBack } = useAppNavigation('/settings/household/shelves')
  const navigate = useNavigate()
  const { registerDirtyState, registerSaveControl } = useShelfLayout()
  // A household member sees this page read only (households H5 task F.5)
  const { canEditCatalog, roleKnown } = usePermissions()

  // The whole name map: the app-language field and the "Other languages"
  // fold both edit it (catalog names, plan task F.2)
  const [names, setNames] = useState<LocalizedNames>({})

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

  // isDirty — compare current state vs saved shelf data. Every language
  // counts, so a change in the fold alone is unsaved too.
  const isDirty = useMemo(() => {
    if (!shelf) return false
    return !sameNames(names, rowNames(shelf))
  }, [names, shelf])

  // Notify parent layout of dirty state
  useEffect(() => {
    registerDirtyState(isDirty)
  }, [isDirty, registerDirtyState])

  const canSave =
    !!shelf && canEditCatalog && !nameError && isDirty && !updateShelf.isPending

  // The one save, for Save and for the unsaved-changes dialog. Answers
  // whether it worked; a failure has shown its toast. It does not navigate:
  // Save goes back after it (`handleSave`), the dialog goes where the user
  // pressed (design 2026-11-25).
  const saveShelf = async (): Promise<boolean> => {
    if (!shelf || !canSave) return false
    const saved = nameSave(names, language)
    let data: Parameters<typeof updateShelf.mutateAsync>[0]['data']
    if (shelf.type === 'filter') {
      data = {
        // The hook sends `saved.names` from `newNames` only
        ...saved,
        // The stored config, unchanged, through the one builder (shelf
        // consumable decision C21). A hand-made copy dropped the Consumable
        // rule, and in cloud the hook then sent `consumable: null`.
        filterConfig: buildFilterConfig(shelf.filterConfig, {}),
      }
    } else {
      data = saved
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
      return false
    }
    return true
  }

  useRegisterSaveControl(registerSaveControl, canSave, saveShelf)

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault()
    void saveShelf().then((saved) => {
      if (saved) goBack()
    })
  }

  if (isLoading) return <LoadingSpinner />
  if (!shelf) return null

  return (
    <form className="p-4 space-y-6 max-w-2xl mx-auto" onSubmit={handleSave}>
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
      />

      {/* Save and Delete: not for a household member */}
      {canEditCatalog && (
        <>
          <Button
            type="submit"
            className="mt-2 w-full"
            variant="primary"
            disabled={!!nameError || !isDirty || updateShelf.isPending}
            isLoading={updateShelf.isPending}
          >
            {t('common.save')}
          </Button>

          {/* Delete */}
          <DeleteButton
            trigger={t('settings.shelves.deleteButton')}
            buttonClassName="mt-2 w-full"
            dialogTitle={t('settings.shelves.deleteTitle', {
              name: displayName(shelf),
            })}
            dialogDescription={t('settings.shelves.deleteDescription')}
            // Awaited, so `DeleteButton` sees a failure and says so
            onDelete={async () => {
              await deleteShelf.mutateAsync(shelf.id)
              navigate({ to: '/settings/household/shelves' })
            }}
          />
        </>
      )}
    </form>
  )
}
