import { createFileRoute, useRouterState } from '@tanstack/react-router'
import { ArrowLeft, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HouseholdPageTitle } from '@/components/household/HouseholdPageTitle'
import { NotesDeletedToo } from '@/components/notes/NotesDeletedToo'
import { EmptyState } from '@/components/shared/EmptyState'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { NewVendorDialog } from '@/components/vendor/NewVendorDialog'
import { VendorCard } from '@/components/vendor/VendorCard'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { usePermissions } from '@/hooks/usePermissions'
import { useScrollRestoration } from '@/hooks/useScrollRestoration'
import { useVendorItemCounts } from '@/hooks/useVendorItemCounts'
import { useDeleteVendor, useVendors } from '@/hooks/useVendors'
import { sortRowsByName } from '@/lib/catalogNameRows'

export const Route = createFileRoute('/settings/household/vendors/')({
  component: VendorSettings,
})

function VendorSettings() {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const [open, setOpen] = useState(false)
  const { goBack } = useAppNavigation('/settings')
  const { data: vendors = [], isLoading } = useVendors()
  const deleteVendor = useDeleteVendor()
  const vendorCounts = useVendorItemCounts()
  // A household member sees the vendors read-only (households H5 task F.5).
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

  const sortedVendors = sortRowsByName(vendors, language)

  return (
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
            <HouseholdPageTitle current="/settings/household/vendors" />
          </h1>
        </div>
        {canEditCatalog && (
          <Button
            size="icon"
            className="lg:w-auto lg:px-3"
            icon={<Plus />}
            aria-label={t('settings.vendors.newButton')}
            onClick={() => setOpen(true)}
          >
            <span className="hidden lg:inline">
              {t('settings.vendors.newButton')}
            </span>
          </Button>
        )}
      </Toolbar>

      <div
        ref={scrollRef}
        className="overflow-y-auto [container-type:size] space-y-px pb-4"
      >
        {/* Why there is no add, edit or delete (H5 task F.5) */}
        {showReadOnlyNote && sortedVendors.length > 0 && <ReadOnlyNote />}
        {sortedVendors.length === 0 ? (
          <EmptyState
            title={t('settings.vendors.empty.title')}
            description={
              !showReadOnlyNote
                ? t('settings.vendors.empty.description')
                : t('settings.catalogReadOnly')
            }
          />
        ) : (
          sortedVendors.map((vendor) => (
            <VendorCard
              key={vendor.id}
              vendor={vendor}
              itemCount={vendorCounts.get(vendor.id) ?? 0}
              deleteNote={
                <NotesDeletedToo target={{ kind: 'vendor', id: vendor.id }} />
              }
              {...(canEditCatalog && {
                onDelete: async () => {
                  await deleteVendor.mutateAsync(vendor.id)
                },
              })}
            />
          ))
        )}
      </div>
      <NewVendorDialog
        open={open}
        onOpenChange={setOpen}
        // Template names while typing; not for a household member (P.2)
        templateSuggestions={canEditCatalog}
      />
    </div>
  )
}
