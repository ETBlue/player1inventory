import { createFileRoute } from '@tanstack/react-router'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { VendorInfoForm } from '@/components/vendor/VendorInfoForm'
import { VendorLinkSuggestionsNote } from '@/components/vendor/VendorLinkSuggestionsNote'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useLinkSuggestions } from '@/hooks/useLinkSuggestions'
import { usePermissions } from '@/hooks/usePermissions'
import { useVendorLayout } from '@/hooks/useVendorLayout'
import {
  useDeleteVendor,
  useItemCountByVendor,
  useUpdateVendor,
  useVendors,
} from '@/hooks/useVendors'
import { showSaveError } from '@/lib/saveError'

export const Route = createFileRoute('/settings/household/vendors/$id/')({
  component: VendorInfoTab,
})

function VendorInfoTab() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const { data: vendors = [] } = useVendors()
  const vendor = vendors.find((v) => v.id === id)
  const updateVendor = useUpdateVendor()
  const { registerDirtyState, registerSaveControl, saveSlot } =
    useVendorLayout()
  const { goBack } = useAppNavigation()
  const deleteVendor = useDeleteVendor()
  const { data: affectedItemCount = 0 } = useItemCountByVendor(id)
  // The waiting link suggestions of this vendor (vendor links plan PR V2b).
  // Cloud only: local mode answers `[]`, so no line shows
  const { data: waitingLinks } = useLinkSuggestions('pending')
  const waitingHere =
    waitingLinks?.filter((row) => row.vendorId === id).length ?? 0
  // A household member sees this page read only (households H5 task F.5)
  const {
    canEditCatalog,
    roleKnown,
    isLoading: rolesLoading,
  } = usePermissions()

  const handleDelete = async () => {
    if (!vendor) return
    // Awaited, so `DeleteButton` sees a failure and says so
    await deleteVendor.mutateAsync(id)
    goBack()
  }

  if (!vendor) return null
  // Wait for the household role before the form mounts. The name field has
  // `autoFocus={readOnly ? false : 'whenIdle'}`, and React focuses only on mount: a form mounted
  // read-only while the role loads would never take the focus for an owner.
  // When the role cannot be read at all, `isLoading` is false and the form
  // shows read-only (the safe default), with no note (`roleKnown` is false).
  if (rolesLoading) return null

  return (
    <div className="p-4 bg-background-elevated min-h-[100cqh]">
      <div className="max-w-2xl mx-auto">
        {roleKnown && !canEditCatalog && (
          <ReadOnlyNote
            className="px-0"
            text={t('settings.catalogReadOnlyItem')}
          />
        )}
        <VendorInfoForm
          vendor={vendor}
          // Template names while typing; not for a household member (P.2)
          templateSuggestions={canEditCatalog}
          aboveLinks={
            <VendorLinkSuggestionsNote vendorId={id} count={waitingHere} />
          }
          onSave={(data) =>
            updateVendor
              // The whole names map: the form edited one language of it
              .mutateAsync({
                id: vendor.id,
                updates: data,
                newNames: data.names,
              })
              // A failed save shows a toast and keeps the page, so the
              // person can try again. The error is passed on so the form
              // knows the save failed; the form catches it.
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
          isPending={updateVendor.isPending}
          onDirtyChange={registerDirtyState}
          readOnly={!canEditCatalog}
        />
        {canEditCatalog && (
          <div className="max-w-2xl mx-auto">
            <DeleteButton
              trigger={
                <>
                  <Trash2 />
                  {t('common.delete')}
                </>
              }
              dialogTitle={t('settings.vendors.deleteTitle')}
              buttonClassName="mt-4 w-full"
              dialogDescription={
                <>
                  {affectedItemCount > 0
                    ? t('settings.vendors.deleteWithItems', {
                        name: displayName(vendor),
                        count: affectedItemCount,
                      })
                    : t('settings.vendors.deleteNoItems', {
                        name: displayName(vendor),
                      })}
                  {/* Notes about this vendor go with it (notes design 10.6, G7) */}
                  <NotesDeletedToo target={{ kind: 'vendor', id: vendor.id }} />
                </>
              }
              onDelete={handleDelete}
            />
          </div>
        )}
      </div>
    </div>
  )
}
