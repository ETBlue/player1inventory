import { createFileRoute, Navigate, Outlet } from '@tanstack/react-router'
import { CircleSlash, KeyRound, KeySquare } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DetailTab, DetailTabs } from '@/components/shared/DetailTabs'
import { LayoutInnerPages } from '@/components/shared/LayoutInnerPages'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'

export const Route = createFileRoute('/settings/access-tokens')({
  component: AccessTokensRoute,
})

/**
 * The person's own access tokens are on the server. Local mode has none, so
 * a person who opens the URL there goes to `/settings`.
 */
function AccessTokensRoute() {
  const { mode } = useDataMode()
  if (mode !== 'cloud') return <Navigate to="/settings" replace />
  return <AccessTokensLayout />
}

/**
 * The **Access tokens** page: the person's own tokens, not the household's,
 * so it is not under `/settings/household`. Row 1: Back and the title. Row 2:
 * the tabs **Active** (the default, `/settings/access-tokens`) and
 * **Revoked** (`/settings/access-tokens/revoked`) (design guide, *Patterns ›
 * Detail Page Top Bar*). Each tab is `ConnectedAccessTokenList`.
 */
export function AccessTokensLayout() {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/settings')
  return (
    <LayoutInnerPages
      title={t('settings.account.tokens.title')}
      icon={<KeyRound className="h-4 w-4 text-foreground-muted" />}
      onBack={goBack}
      tabs={
        <DetailTabs label={t('settings.account.tokens.tabsLabel')}>
          <DetailTab
            to="/settings/access-tokens"
            activeOptions={{ exact: true }}
            icon={KeySquare}
            label={t('settings.account.tokens.tabActive')}
          />
          <DetailTab
            to="/settings/access-tokens/revoked"
            icon={CircleSlash}
            label={t('settings.account.tokens.tabRevoked')}
          />
        </DetailTabs>
      }
    >
      <Outlet />
    </LayoutInnerPages>
  )
}
