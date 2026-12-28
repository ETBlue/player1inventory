import { useUser } from '@clerk/react'
import { KeyRound, UserRound } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DataModeCard } from '@/components/settings/DataModeCard'
import { SettingsNavCard } from '@/components/settings/SettingsNavCard'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useDataMode } from '@/hooks/useDataMode'
import { useLanguage } from '@/hooks/useLanguage'
import { getE2ETestUserId } from '@/lib/e2eUser'
import { formatDate } from '@/lib/formatDate'
import { cn } from '@/lib/utils'

// ─── Which user source applies ───────────────────────────────────────────────
//
// Clerk's `useUser()` throws when there is no `ClerkProvider`. `main.tsx`
// renders none in local mode and none in E2E cloud mode
// (`VITE_E2E_TEST_USER_ID` set). So `useUser()` is called ONLY inside the
// `…WithUser` components below, and those render only in real cloud mode. This
// is the same split as `DataModeCard.tsx` (`CloudModeSectionWithUser` /
// `CloudModeSectionE2E`), plan decision P8.
type UserSource = 'local' | 'e2e' | 'clerk'

function useUserSource(): UserSource {
  const { mode } = useDataMode()
  if (mode === 'local') return 'local'
  // Read at render time, so a test can switch it with `vi.stubEnv`.
  return import.meta.env.VITE_E2E_TEST_USER_ID ? 'e2e' : 'clerk'
}

// ─── The 👤 Account label ────────────────────────────────────────────────────

function AccountLabelWithUser() {
  const { t } = useTranslation()
  const { user } = useUser()
  // An account may have no name. Fall back to the local-mode label.
  return <>{user?.fullName?.trim() || t('settings.account.title')}</>
}

/**
 * The label of the 👤 Account entry: the user's name in real cloud mode, and
 * "Account" in local mode, in E2E cloud mode, and when the name is empty.
 * Used by the desktop sidebar button, the Account view heading and the mobile
 * accordion trigger, so all three always say the same thing.
 */
export function AccountLabel() {
  const { t } = useTranslation()
  const source = useUserSource()
  if (source === 'clerk') return <AccountLabelWithUser />
  return <>{t('settings.account.title')}</>
}

// ─── Account details ─────────────────────────────────────────────────────────

type DetailRow = { labelKey: string; value: string | null | undefined }

function AccountCard({
  rows,
  compact,
}: {
  rows: DetailRow[]
  compact: boolean
}) {
  const { t } = useTranslation()
  return (
    <Card className="space-y-2 px-4">
      <CardHeader className="flex items-center gap-4">
        <UserRound className="h-5 w-5 text-foreground-muted shrink-0" />
        <CardTitle>{t('settings.account.details.title')}</CardTitle>
      </CardHeader>
      {/* Each pair stacks label over value, so a long email or a TW date
          wraps inside the 224px sidebar instead of overflowing it. */}
      <CardContent className={cn('block', !compact && 'ml-9')}>
        <dl className="space-y-2">
          {rows
            .filter((row) => row.value)
            .map(({ labelKey, value }) => (
              <div key={labelKey}>
                <dt className="text-xs text-foreground-muted">{t(labelKey)}</dt>
                <dd className="break-all">{value}</dd>
              </div>
            ))}
        </dl>
      </CardContent>
    </Card>
  )
}

function AccountCardWithUser({ compact }: { compact: boolean }) {
  const { user } = useUser()
  const { language } = useLanguage()
  const date = (value: Date | null | undefined) =>
    value ? formatDate(value, language) : null

  return (
    <AccountCard
      compact={compact}
      rows={[
        { labelKey: 'settings.account.details.name', value: user?.fullName },
        {
          labelKey: 'settings.account.details.email',
          value: user?.primaryEmailAddress?.emailAddress,
        },
        {
          labelKey: 'settings.account.details.lastSignIn',
          value: date(user?.lastSignInAt),
        },
        {
          labelKey: 'settings.account.details.createdAt',
          value: date(user?.createdAt),
        },
      ]}
    />
  )
}

// E2E stand-in: no Clerk context, so the only thing known is the test user id.
function AccountCardE2E({ compact }: { compact: boolean }) {
  return (
    <AccountCard
      compact={compact}
      rows={[
        {
          labelKey: 'settings.account.details.testUserId',
          // The id this context really sends, so a two-browser spec sees
          // each person's own id (households H5 task F.8).
          value: getE2ETestUserId(),
        },
      ]}
    />
  )
}

// ─── The link to the Access tokens page ──────────────────────────────────────

function AccessTokensLink() {
  const { t } = useTranslation()
  return (
    <SettingsNavCard
      icon={KeyRound}
      label={t('settings.account.tokens.title')}
      description={t('settings.account.tokens.navDescription')}
      to="/settings/access-tokens"
    />
  )
}

// ─── The panel ───────────────────────────────────────────────────────────────

interface AccountPanelProps {
  /**
   * Fit the 224px desktop sidebar: the cards drop their left indent, and the
   * data mode buttons stack in one column. The mobile accordion leaves it off.
   */
  compact?: boolean
}

/**
 * The 👤 Account content: account details and a link row to the Access
 * tokens page (`/settings/access-tokens`, cloud only), then the data mode
 * card. In local mode only the data mode card shows: it is where a local user
 * signs in to cloud (MCP design 9.3). Theme and language are in
 * `PreferencesPanel`. Shared by the desktop sidebar's Account view and the
 * mobile `/settings` accordion, so the two cannot drift apart.
 */
export function AccountPanel({ compact = false }: AccountPanelProps) {
  const source = useUserSource()

  return (
    <div className="space-y-px">
      {source === 'clerk' && <AccountCardWithUser compact={compact} />}
      {source === 'e2e' && <AccountCardE2E compact={compact} />}
      {source !== 'local' && <AccessTokensLink />}
      <DataModeCard compact={compact} />
    </div>
  )
}
