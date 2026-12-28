import { ACCESS_TOKENS_OPEN_MAX } from '@p1i/types'
import { ExternalLink, Plus, Trash2 } from 'lucide-react'
import { useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { sectionHeadingClassName } from '@/components/shared/SectionHeading'
import { Button } from '@/components/ui/button'
import {
  type AccessToken,
  type CreateAccessTokenInput,
  type CreatedAccessToken,
  useCreateAccessToken,
  useMyAccessTokens,
  useRevokeAccessToken,
} from '@/hooks/useAccessTokens'
import { useLanguage } from '@/hooks/useLanguage'
import { type HouseholdChoice, useMyHouseholds } from '@/hooks/useMyHouseholds'
import { formatDate } from '@/lib/formatDate'
import { formatRelativeTime } from '@/lib/formatRelativeTime'
import { MCP_GUIDE_URL } from '@/lib/mcpEndpoint'
import { cn } from '@/lib/utils'
import { NewAccessTokenDialog } from './NewAccessTokenDialog'

/** How many tokens show before "Show all" (MCP design 9.3). */
export const TOKENS_SHOWN_FIRST = 5

/**
 * A token as the list shows it: the fixed prefix, an ellipsis and the last
 * four characters (`p1i_pat_…AbCd`). Not a translated text.
 */
export function maskedToken(lastFour: string): string {
  return `p1i_pat_…${lastFour}`
}

type TokenState = 'open' | 'revoked' | 'expired' | 'noAccess'

/** Which line 3 a token row shows. Revoked and expired win over no access. */
export function tokenState(token: AccessToken, now: Date): TokenState {
  if (token.revokedAt) return 'revoked'
  if (token.expiresAt && new Date(token.expiresAt) <= now) return 'expired'
  if (!token.hasAccess) return 'noAccess'
  return 'open'
}

/**
 * The server's "open": not revoked and not expired. Counts toward the limit.
 * The Active tab shows these; the Revoked tab shows the rest (revoked and
 * expired: neither works any more).
 */
export function isOpen(token: AccessToken, now: Date): boolean {
  const state = tokenState(token, now)
  return state === 'open' || state === 'noAccess'
}

/** Which tab of the Access tokens page the list fills. */
export type AccessTokenView = 'active' | 'revoked'

export interface AccessTokenListProps {
  /**
   * `active`: open tokens (also "No access"), the description, and
   * **New token**. `revoked`: revoked and expired tokens only.
   */
  view: AccessTokenView
  /** The person's tokens, newest first. `undefined` while loading. */
  tokens: AccessToken[] | undefined
  /** The list could not be read and nothing is cached. */
  isError?: boolean
  /** Every household of the person, for the dialog. `undefined` while loading. */
  households: HouseholdChoice[] | undefined
  onCreate: (input: CreateAccessTokenInput) => Promise<CreatedAccessToken>
  /** Rejects on a failure: `DeleteButton` then shows `common.deleteFailed`. */
  onRevoke: (token: AccessToken) => Promise<void>
  /** "Now", for the expired check. Stories pass a fixed date. */
  now?: Date
}

/**
 * One tab of the **Access tokens** page (`/settings/access-tokens`; MCP plan
 * PR 3b, design 9.3). Cloud only. A token lets an AI agent read one
 * household's carts and stock through `/mcp`, and send suggestions
 * (`suggest_names`, `suggest_links`, `suggest_vendor_categories`) that a
 * household owner or manager reviews. It cannot change anything else.
 *
 * A heading with the count, then one compact row per token, stacked text, no
 * table: the name and a Revoke icon button; `p1i_pat_…AbCd` · the household
 * name (as stored, no `capitalize`); then the expiry and the last use, or
 * "Revoked" / "Expired" (no Revoke button), or "No access to {household}"
 * (Revoke stays, so the person can clean it up). The 5 newest show, then
 * "Show all ({n})".
 *
 * After a revoke the row moves to the Revoked tab, so focus moves to the
 * list heading. **New token** (Active tab only) opens
 * `NewAccessTokenDialog`, mounted only while open, so the one-time token is
 * gone once it closes.
 */
export function AccessTokenList({
  view,
  tokens,
  isError = false,
  households,
  onCreate,
  onRevoke,
  now = new Date(),
}: AccessTokenListProps) {
  const { t } = useTranslation()
  const { language } = useLanguage()
  const [dialogOpen, setDialogOpen] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const headingId = useId()
  const limitNoteId = useId()

  const openCount = (tokens ?? []).filter((token) => isOpen(token, now)).length
  const atLimit = openCount >= ACCESS_TOKENS_OPEN_MAX
  const inView = tokens?.filter(
    (token) => isOpen(token, now) === (view === 'active'),
  )
  const shown =
    showAll || !inView ? inView : inView.slice(0, TOKENS_SHOWN_FIRST)

  const handleRevoke = async (token: AccessToken) => {
    await onRevoke(token)
    // The row's Revoke button is gone after the list is read again.
    headingRef.current?.focus()
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3 px-4 py-4">
      {view === 'active' && (
        <p className="text-foreground-muted">
          {t('settings.account.tokens.description')}{' '}
          <a
            href={MCP_GUIDE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-foreground-default underline underline-offset-2"
          >
            {t('settings.account.tokens.howToConnect')}
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        </p>
      )}
      <h2
        ref={headingRef}
        id={headingId}
        tabIndex={-1}
        className={sectionHeadingClassName({
          lineAbove: false,
          spaceAbove: false,
        })}
      >
        {t(
          view === 'active'
            ? 'settings.account.tokens.activeHeading'
            : 'settings.account.tokens.revokedHeading',
          { count: inView?.length ?? 0 },
        )}
      </h2>

      {isError ? (
        <output className="block">
          {t('settings.account.tokens.loadError')}
        </output>
      ) : !shown ? (
        <output className="block text-foreground-muted">
          {t('common.loading')}
        </output>
      ) : shown.length === 0 ? (
        <p className="text-foreground-muted">
          {t(
            view === 'active'
              ? 'settings.account.tokens.empty'
              : 'settings.account.tokens.emptyRevoked',
          )}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map((token) => {
            const state = tokenState(token, now)
            const canRevoke = state === 'open' || state === 'noAccess'
            return (
              <li key={token.id} data-token-row={state}>
                <div className="flex items-start gap-2">
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate font-medium',
                      !canRevoke && 'text-foreground-muted',
                    )}
                  >
                    {token.name}
                  </span>
                  {canRevoke && (
                    <DeleteButton
                      trigger={<Trash2 />}
                      buttonSize="icon-sm"
                      buttonAriaLabel={t('settings.account.tokens.revoke', {
                        name: token.name,
                      })}
                      dialogTitle={t('settings.account.tokens.revokeTitle', {
                        name: token.name,
                      })}
                      dialogDescription={t(
                        'settings.account.tokens.revokeDescription',
                      )}
                      confirmLabel={t('settings.account.tokens.revokeConfirm')}
                      onDelete={() => handleRevoke(token)}
                    />
                  )}
                </div>
                <p className="break-words text-xs text-foreground-muted">
                  <span className="font-mono">
                    {maskedToken(token.lastFour)}
                  </span>
                  {' · '}
                  {token.household.name}
                </p>
                <p className="text-xs text-foreground-muted">
                  {state === 'revoked' && t('settings.account.tokens.revoked')}
                  {state === 'expired' && t('settings.account.tokens.expired')}
                  {state === 'noAccess' &&
                    t('settings.account.tokens.noAccess', {
                      household: token.household.name,
                    })}
                  {state === 'open' && (
                    <>
                      {token.expiresAt
                        ? t('settings.account.tokens.expires', {
                            date: formatDate(
                              new Date(token.expiresAt),
                              language,
                            ),
                          })
                        : t('settings.account.tokens.neverExpires')}
                      {' · '}
                      {token.lastUsedAt
                        ? t('settings.account.tokens.lastUsed', {
                            when: formatRelativeTime(
                              new Date(token.lastUsedAt),
                              language,
                            ),
                          })
                        : t('settings.account.tokens.neverUsed')}
                    </>
                  )}
                </p>
              </li>
            )
          })}
        </ul>
      )}

      {inView && !showAll && inView.length > TOKENS_SHOWN_FIRST && (
        <Button
          type="button"
          variant="neutral-ghost"
          size="sm"
          onClick={() => setShowAll(true)}
        >
          {t('settings.account.tokens.showAll', { count: inView.length })}
        </Button>
      )}

      {view === 'active' && (
        <>
          <Button
            type="button"
            variant="neutral-outline"
            disabled={atLimit}
            aria-describedby={atLimit ? limitNoteId : undefined}
            onClick={() => setDialogOpen(true)}
          >
            <Plus />
            {t('settings.account.tokens.newToken')}
          </Button>
          {atLimit && (
            <p id={limitNoteId} className="text-xs text-foreground-muted">
              {t('settings.account.tokens.limitReached', {
                count: ACCESS_TOKENS_OPEN_MAX,
              })}
            </p>
          )}
        </>
      )}

      {dialogOpen && (
        <NewAccessTokenDialog
          households={households}
          onCreate={onCreate}
          onClose={() => setDialogOpen(false)}
        />
      )}
    </section>
  )
}

/**
 * The list with its data: the person's tokens, households and the two
 * writes. What each tab of the Access tokens page renders.
 */
export function ConnectedAccessTokenList({ view }: { view: AccessTokenView }) {
  const tokens = useMyAccessTokens()
  const households = useMyHouseholds()
  const { create } = useCreateAccessToken()
  const { revoke } = useRevokeAccessToken()
  return (
    <AccessTokenList
      view={view}
      tokens={tokens.data}
      isError={tokens.isError}
      households={households.data}
      onCreate={create}
      onRevoke={async (token) => {
        await revoke(token.id)
      }}
    />
  )
}
