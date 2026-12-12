import { createFileRoute, Outlet, useRouter } from '@tanstack/react-router'
import { Info, ListTodo, StickyNote, Store } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { useVendorLayout, VendorLayoutProvider } from '@/hooks/useVendorLayout'
import { useVendors } from '@/hooks/useVendors'
import { sortRowsByName } from '@/lib/catalogNameRows'
import { rowSwitcherGroups } from '@/lib/entitySwitcherGroups'

export const Route = createFileRoute('/settings/household/vendors/$id')({
  component: VendorDetailLayout,
})

function VendorDetailLayoutInner() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { id } = Route.useParams()
  const router = useRouter()
  const { data: vendors = [] } = useVendors()
  const vendor = vendors.find((v) => v.id === id)
  const { isDirty, saveControl, setSaveSlot } = useVendorLayout()
  const { goBack } = useAppNavigation('/settings/household/vendors')

  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // The title is an entity switcher (design
  // docs/global/navigation/2026-12-05-entity-switcher-design.md): the other
  // vendors of Settings › Vendors, in that list's order. A pick
  // keeps the tab (Info, Items or Notes) and replaces the history entry.
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/vendors/${id}`.length)
    .replace(/\/$/, '')
  const switchTo = (nextId: string) =>
    guard.switchTo(`/settings/household/vendors/${nextId}${tabSuffix}`)

  if (!vendor) {
    return <div className="p-4">{t('settings.vendors.notFound')}</div>
  }

  return (
    <>
      <LayoutInnerPages
        title={
          <EntitySwitcher
            kind="vendor"
            currentId={id}
            currentLabel={displayName(vendor)}
            groups={rowSwitcherGroups(
              sortRowsByName(vendors, language),
              displayName,
            )}
            onSelect={switchTo}
            nameClassName="normal-case"
          />
        }
        icon={<Store className="h-4 w-4 text-foreground-muted" />}
        onBack={guard.back}
        // Row 1: back, the switcher and the Info tab's Save (design guide,
        // *Patterns › Forms*, *Save in the top bar*; issue #540). The Info
        // form portals Save into this element; the Items tab leaves it
        // empty. `contents`, so an empty slot adds no flex gap.
        toolbarEnd={<div ref={setSaveSlot} className="contents" />}
        // Row 2: the tabs, the same row as the item page (design guide,
        // *Patterns › Detail Page Top Bar*). Until 2026-12-07 they were
        // icon links at the end of row 1.
        tabs={
          <DetailTabs label={t('settings.vendors.tabsLabel')}>
            <DetailTab
              to="/settings/household/vendors/$id"
              params={{ id }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t('settings.vendors.tabs.info')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/vendors/${id}`)
              }
            />
            <DetailTab
              to="/settings/household/vendors/$id/items"
              params={{ id }}
              icon={ListTodo}
              label={t('settings.vendors.tabs.items')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/vendors/${id}/items`)
              }
            />
            {/* The vendor's note at every location (notes descriptions
                plan PR A). A note saves on its own, so this tab has no
                top-bar Save. An unsaved note draft is guarded by the tab
                itself (`NoteDraftGuard`), not by this layout's guard. */}
            <DetailTab
              to="/settings/household/vendors/$id/notes"
              params={{ id }}
              icon={StickyNote}
              label={t('settings.vendors.tabs.notes')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/vendors/${id}/notes`)
              }
            />
          </DetailTabs>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>

      {/* Cancel · Discard · Save (design 2026-11-25). Save runs the Info
          form's own save and goes where the user pressed only when it
          worked. */}
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={saveControl}
      />
    </>
  )
}

function VendorDetailLayout() {
  const { id } = Route.useParams()
  return (
    // Keyed by the id: a switch to another row starts with a clean form
    // and a clean unsaved-changes state
    <VendorLayoutProvider key={id}>
      <VendorDetailLayoutInner />
    </VendorLayoutProvider>
  )
}
