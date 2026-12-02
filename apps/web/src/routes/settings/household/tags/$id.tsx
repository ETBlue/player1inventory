import {
  createFileRoute,
  Link,
  Outlet,
  useNavigate,
  useRouter,
} from '@tanstack/react-router'
import { Info, ListTodo, Tags } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDisplayName } from '@/hooks/useDisplayName'
import { TagLayoutProvider, useTagLayout } from '@/hooks/useTagLayout'
import { useTags } from '@/hooks/useTags'

export const Route = createFileRoute('/settings/household/tags/$id')({
  component: TagDetailLayout,
})

function TagDetailLayoutInner() {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const { id } = Route.useParams()
  const navigate = useNavigate()
  const router = useRouter()
  const { data: tags = [] } = useTags()
  const tag = tags.find((tag) => tag.id === id)
  const { isDirty, saveControl } = useTagLayout()
  const { goBack } = useAppNavigation('/settings/household/tags')

  const [showDiscardDialog, setShowDiscardDialog] = useState(false)
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(
    null,
  )

  const handleTabClick = (
    e: React.MouseEvent<HTMLAnchorElement>,
    path: string,
  ) => {
    if (isDirty && router.state.location.pathname !== path) {
      e.preventDefault()
      setPendingNavigation(path)
      setShowDiscardDialog(true)
    }
  }

  const handleBackClick = () => {
    if (isDirty) {
      setPendingNavigation('BACK')
      setShowDiscardDialog(true)
    } else {
      goBack()
    }
  }

  const confirmDiscard = () => {
    if (pendingNavigation) {
      setShowDiscardDialog(false)
      if (pendingNavigation === 'BACK') {
        goBack()
      } else {
        navigate({ to: pendingNavigation })
      }
      setPendingNavigation(null)
    }
  }

  const cancelDiscard = () => {
    setShowDiscardDialog(false)
    setPendingNavigation(null)
  }

  if (!tag) {
    return <div className="p-4">{t('settings.tags.detail.notFound')}</div>
  }

  return (
    <>
      <LayoutInnerPages
        title={displayName(tag)}
        icon={<Tags className="h-4 w-4 text-foreground-muted" />}
        onBack={handleBackClick}
        toolbarEnd={
          <div className="flex items-center -my-2">
            <Link
              to="/settings/household/tags/$id"
              params={{ id }}
              activeOptions={{ exact: true }}
              aria-label={t('settings.tags.tabs.info')}
              className="px-3 py-4 -mb-[2px] border-b-2 border-accessory-default hover:bg-background-base transition-colors"
              activeProps={{ className: 'border-foreground-muted' }}
              onClick={(e) =>
                handleTabClick(e, `/settings/household/tags/${id}`)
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
                handleTabClick(e, `/settings/household/tags/${id}/items`)
              }
            >
              <ListTodo className="h-4 w-4" />
            </Link>
          </div>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>

      {/* Cancel · Discard · Save (design 2026-11-25). Save runs the Info
          form's own save and goes where the user pressed only when it
          worked. */}
      <UnsavedChangesDialog
        open={showDiscardDialog}
        onCancel={cancelDiscard}
        onLeave={confirmDiscard}
        saveControl={saveControl}
      />
    </>
  )
}

function TagDetailLayout() {
  return (
    <TagLayoutProvider>
      <TagDetailLayoutInner />
    </TagLayoutProvider>
  )
}
