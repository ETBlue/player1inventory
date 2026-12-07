import {
  createFileRoute,
  Link,
  Outlet,
  useRouter,
} from '@tanstack/react-router'
import { Info, ListTodo, Tags } from 'lucide-react'
import { useTranslation } from 'react-i18next'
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
        toolbarEnd={
          <>
            {/* The Info tab's Save (design guide, *Patterns › Forms*,
                *Save in the top bar*; issue #540). The Info form portals
                it into this element; the other tabs leave it empty.
                Before the tab links, so the tabs do not move when the
                person switches tab. `contents`, so an empty slot adds no
                flex gap. */}
            <div ref={setSaveSlot} className="contents" />
            <div className="flex items-center -my-2">
              <Link
                to="/settings/household/tags/$id"
                params={{ id }}
                activeOptions={{ exact: true }}
                aria-label={t('settings.tags.tabs.info')}
                className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                activeProps={{ className: 'border-foreground-muted' }}
                onClick={(e) =>
                  guard.onTabClick(e, `/settings/household/tags/${id}`)
                }
              >
                <Info className="h-4 w-4" />
              </Link>
              <Link
                to="/settings/household/tags/$id/items"
                params={{ id }}
                aria-label={t('settings.tags.tabs.items')}
                className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
                activeProps={{ className: 'border-foreground-muted' }}
                onClick={(e) =>
                  guard.onTabClick(e, `/settings/household/tags/${id}/items`)
                }
              >
                <ListTodo className="h-4 w-4" />
              </Link>
            </div>
          </>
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
