import { createFileRoute, Outlet, useRouter } from '@tanstack/react-router'
import { Info, ListTodo, Tags } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import { TagLayoutProvider, useTagLayout } from '@/hooks/useTagLayout'
import { useTags, useTagTypes } from '@/hooks/useTags'
import { tagListGroups } from '@/lib/entityListOrder'
import { tagSwitcherGroups } from '@/lib/entitySwitcherGroups'

export const Route = createFileRoute('/settings/household/tags/$id')({
  component: TagDetailLayout,
})

function TagDetailLayoutInner() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const language = useAppLanguage()
  const { data: tagTypes = [] } = useTagTypes()
  const { id } = Route.useParams()
  const router = useRouter()
  const { data: tags = [] } = useTags()
  const tag = tags.find((tag) => tag.id === id)
  const { isDirty, saveControl, setSaveSlot } = useTagLayout()
  const { goBack } = useAppNavigation('/settings/household/tags')

  const guard = useDetailLeaveGuard({ isDirty, goBack })

  // The title is an entity switcher (design
  // docs/global/navigation/2026-12-05-entity-switcher-design.md): the other
  // tags of Settings › Tags, in that list's order. A pick
  // keeps the tab (Info or Items) and replaces the history entry.
  const tabSuffix = router.state.location.pathname
    .slice(`/settings/household/tags/${id}`.length)
    .replace(/\/$/, '')
  const switchTo = (nextId: string) =>
    guard.switchTo(`/settings/household/tags/${nextId}${tabSuffix}`)

  if (!tag) {
    return <div className="p-4">{t('settings.tags.detail.notFound')}</div>
  }

  return (
    <>
      <LayoutInnerPages
        title={
          <EntitySwitcher
            kind="tag"
            currentId={id}
            currentLabel={displayName(tag)}
            groups={tagSwitcherGroups(
              tagListGroups(tagTypes, tags, language),
              displayName,
            )}
            onSelect={switchTo}
            nameClassName="capitalize"
          />
        }
        icon={<Tags className="h-4 w-4 text-foreground-muted" />}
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
          <DetailTabs label={t('settings.tags.tabsLabel')}>
            <DetailTab
              to="/settings/household/tags/$id"
              params={{ id }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t('settings.tags.tabs.info')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/tags/${id}`)
              }
            />
            <DetailTab
              to="/settings/household/tags/$id/items"
              params={{ id }}
              icon={ListTodo}
              label={t('settings.tags.tabs.items')}
              onClick={(e) =>
                guard.onTabClick(e, `/settings/household/tags/${id}/items`)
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

function TagDetailLayout() {
  const { id } = Route.useParams()
  return (
    // Keyed by the id: a switch to another row starts with a clean form
    // and a clean unsaved-changes state
    <TagLayoutProvider key={id}>
      <TagDetailLayoutInner />
    </TagLayoutProvider>
  )
}
