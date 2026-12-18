import { ExternalLink, Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/hooks/useDisplayName'
import type { LinkSuggestionView } from '@/hooks/useLinkSuggestions'
import { formatDate } from '@/lib/formatDate'
import { linkHost, normalizeText, VENDOR_LINK_KINDS } from '@/types'

interface LinkSuggestionLineProps {
  suggestion: LinkSuggestionView
  /** The vendor's shown name, for the button names. */
  vendorName: string
  /** `waiting`: Add and Reject. `rejected`: Restore and Delete forever. */
  state: 'waiting' | 'rejected'
  /** A household `member`: no buttons. */
  readOnly: boolean
  /** A write runs: the buttons are off. */
  busy: boolean
  onAdd?: () => void
  onReject?: () => void
  onRestore?: () => void
  /**
   * Return the delete's promise: a rejection shows `common.deleteFailed`
   * (`DeleteButton`).
   */
  onDelete?: () => Promise<void>
}

/**
 * One suggested vendor link on the Suggested links page (vendor links design
 * 4.7 and 4.8; plan PR V2b).
 *
 * The person decides about an ADDRESS here, so this is the one place where a
 * read-only link shows it (design 4.8; the owner rule of PR #664 is that a
 * person sees an address only where they can edit it): the host in bold, from
 * `new URL().hostname` (so an international domain shows in its `xn--` form
 * and a look-alike letter is visible), then the full address as text. The
 * host opens the page in a new tab, with `rel="noopener noreferrer"`.
 *
 * The title, when the agent gave one, is marked as written by the AI. Then
 * the kind ("Online shop"; a kind this app does not know is "Other site"),
 * who sent it, and on Rejected when.
 */
export function LinkSuggestionLine({
  suggestion,
  vendorName,
  state,
  readOnly,
  busy,
  onAdd,
  onReject,
  onRestore,
  onDelete,
}: LinkSuggestionLineProps) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const url = suggestion.url.trim()
  const host = linkHost(url) ?? url
  const title = normalizeText(suggestion.title)?.replace(/\s+/g, ' ') ?? null
  const kind = (VENDOR_LINK_KINDS as readonly string[]).includes(
    suggestion.kind,
  )
    ? t(`links.kinds.${suggestion.kind}`)
    : t('links.kinds.other')
  const names = { host, vendor: vendorName }
  const rejectedAt = suggestion.rejectedAt
    ? new Date(suggestion.rejectedAt)
    : undefined
  const when =
    rejectedAt && !Number.isNaN(rejectedAt.getTime())
      ? formatDate(rejectedAt, language)
      : ''
  const origin = suggestion.by
    ? t('linkSuggestions.sentBy', { name: suggestion.by })
    : t('linkSuggestions.sentByGone')

  return (
    <li className="space-y-1 px-4 py-3" data-link-suggestion>
      {title !== null && (
        <p className="break-words">
          <span className="font-medium">{title}</span>{' '}
          <span className="text-xs text-foreground-muted">
            ({t('linkSuggestions.aiTitle')})
          </span>
        </p>
      )}
      <p className="text-sm text-foreground-muted">{kind}</p>
      <p className="min-w-0">
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="break-all underline underline-offset-2"
        >
          <strong className="font-bold">{host}</strong>
          <ExternalLink
            aria-hidden="true"
            className="ml-1 inline size-3.5 align-[-0.125em]"
          />{' '}
          <span className="sr-only">{t('links.opensNewTab')}</span>
        </a>
      </p>
      <p className="break-all text-sm" data-link-suggestion-url>
        {url}
      </p>
      <p className="text-sm text-foreground-muted">
        {origin}
        {state === 'rejected' && when !== '' && (
          <>
            {' · '}
            {t('linkSuggestions.rejectedOn', { date: when })}
          </>
        )}
      </p>
      {!readOnly && state === 'waiting' && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            disabled={busy}
            aria-label={t('linkSuggestions.addLabel', names)}
            onClick={onAdd}
          >
            {t('linkSuggestions.add')}
          </Button>
          <Button
            size="sm"
            variant="neutral-outline"
            disabled={busy}
            aria-label={t('linkSuggestions.rejectLabel', names)}
            onClick={onReject}
          >
            {t('linkSuggestions.reject')}
          </Button>
        </div>
      )}
      {!readOnly && state === 'rejected' && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="neutral-outline"
            disabled={busy}
            aria-label={t('linkSuggestions.restoreLabel', names)}
            onClick={onRestore}
          >
            {t('linkSuggestions.restore')}
          </Button>
          {onDelete && (
            <DeleteButton
              disabled={busy}
              buttonSize="sm"
              buttonAriaLabel={t('linkSuggestions.deleteForeverLabel', names)}
              trigger={
                <>
                  <Trash2 />
                  {t('linkSuggestions.deleteForever')}
                </>
              }
              dialogTitle={t('linkSuggestions.deleteForeverTitle')}
              dialogDescription={t('linkSuggestions.deleteForeverDescription', {
                url,
              })}
              confirmLabel={t('linkSuggestions.deleteForever')}
              onDelete={onDelete}
            />
          )}
        </div>
      )}
    </li>
  )
}
