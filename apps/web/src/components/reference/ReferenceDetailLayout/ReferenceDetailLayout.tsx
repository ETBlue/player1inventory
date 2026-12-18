import { Outlet, useRouter } from '@tanstack/react-router'
import { Activity, FlaskConical, Info } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ReferencePageKind } from '@/components/reference/ReferenceListPage'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
import { EntitySwitcher } from '@/components/shared/EntitySwitcher'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDetailLeaveGuard } from '@/hooks/useDetailLeaveGuard'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useEffects, useNutrients } from '@/hooks/useNutrients'
import {
  ReferenceLayoutProvider,
  useReferenceLayout,
} from '@/hooks/useReferenceLayout'
import { nutrientTree } from '@/lib/referencePages'

interface ReferenceDetailLayoutProps {
  kind: ReferencePageKind
  /** The row's ref: `b:<key>` or `h:<id>`. */
  refId: string
}

function ReferenceDetailLayoutInner({
  kind,
  refId,
}: ReferenceDetailLayoutProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const router = useRouter()
  const nutrients = useNutrients()
  const effects = useEffects()
  const { isDirty, saveControl, setSaveSlot } = useReferenceLayout()
  const section = kind === 'nutrient' ? 'nutrients' : 'effects'
  const base = `/settings/household/${section}`
  const { goBack } = useAppNavigation(base)
  const guard = useDetailLeaveGuard({ isDirty, goBack })

  const entries =
    kind === 'nutrient'
      ? nutrientTree(nutrients.data ?? []).map(({ nutrient, depth }) => ({
          id: nutrient.ref,
          label: displayName(nutrient),
          names: nutrient.names,
          depth,
        }))
      : (effects.data ?? []).map((effect) => ({
          id: effect.ref,
          label: displayName(effect),
          names: effect.names,
        }))
  const current = entries.find((entry) => entry.id === refId)
  const loading = kind === 'nutrient' ? nutrients.isLoading : effects.isLoading
  if (!current) {
    if (loading) return null
    return <div className="p-4">{t(`settings.${section}.notFound`)}</div>
  }

  // A pick keeps the tab, like the tag page
  const here = `${base}/${refId}`
  const secondTab = kind === 'nutrient' ? 'effects' : 'nutrients'
  const tabSuffix = router.state.location.pathname
    .replace(/\/$/, '')
    .endsWith(`/${secondTab}`)
    ? `/${secondTab}`
    : ''

  return (
    <>
      <LayoutInnerPages
        title={
          <EntitySwitcher
            kind={kind}
            currentId={refId}
            currentLabel={current.label}
            groups={[{ id: section, entries }]}
            onSelect={(next) => guard.switchTo(`${base}/${next}${tabSuffix}`)}
            nameClassName="capitalize"
          />
        }
        icon={
          kind === 'nutrient' ? (
            <FlaskConical className="h-4 w-4 text-foreground-muted" />
          ) : (
            <Activity className="h-4 w-4 text-foreground-muted" />
          )
        }
        onBack={guard.back}
        toolbarEnd={<div ref={setSaveSlot} className="contents" />}
        tabs={
          <DetailTabs label={t(`settings.${section}.tabsLabel`)}>
            <DetailTab
              to={
                kind === 'nutrient'
                  ? '/settings/household/nutrients/$ref'
                  : '/settings/household/effects/$ref'
              }
              params={{ ref: refId }}
              activeOptions={{ exact: true }}
              icon={Info}
              label={t(`settings.${section}.tabs.info`)}
              onClick={(e) => guard.onTabClick(e, here)}
            />
            <DetailTab
              to={
                kind === 'nutrient'
                  ? '/settings/household/nutrients/$ref/effects'
                  : '/settings/household/effects/$ref/nutrients'
              }
              params={{ ref: refId }}
              icon={kind === 'nutrient' ? Activity : FlaskConical}
              label={t(`settings.${section}.tabs.${secondTab}`)}
              onClick={(e) => guard.onTabClick(e, `${here}/${secondTab}`)}
            />
          </DetailTabs>
        }
      >
        <Outlet key={router.state.location.pathname} />
      </LayoutInnerPages>
      <UnsavedChangesDialog
        open={guard.dialogOpen}
        onCancel={guard.cancel}
        onLeave={guard.confirm}
        saveControl={saveControl}
      />
    </>
  )
}

/**
 * The page of one nutrient or effect (catalog templates design 10.9): the
 * title is a switcher over the list, the tabs are Info and Effects (a
 * nutrient) or Info and Nutrients (an effect). Keyed by the ref, so a
 * switch starts with a clean form.
 */
export function ReferenceDetailLayout(props: ReferenceDetailLayoutProps) {
  return (
    <ReferenceLayoutProvider key={props.refId}>
      <ReferenceDetailLayoutInner {...props} />
    </ReferenceLayoutProvider>
  )
}
