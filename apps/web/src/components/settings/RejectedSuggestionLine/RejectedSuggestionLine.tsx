import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { DeleteButton } from '@/components/shared/DeleteButton'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { formatDate } from '@/lib/formatDate'
import type { Language } from '@/lib/language'
import type { RejectedProposal, RejectedSuggestion } from '@/lib/missingNames'
import { cn } from '@/lib/utils'

interface RejectedSuggestionLineProps {
  /**
   * A rejected AI suggestion (`suggestion`), or a rejected TEMPLATE proposal
   * (`rejection`, plan PR M2b).
   */
  row: RejectedSuggestion | RejectedProposal
  /** A unit line: the shown name of its item (`useDisplayName`). */
  ownerName?: string | undefined
  onRestore: () => void
  /**
   * An AI suggestion only (plan PR M2b): "Delete forever", with a confirm.
   * Return the delete's promise: a rejection shows `common.deleteFailed`
   * (`DeleteButton`). A template proposal has none: Restore deletes its row.
   */
  onDelete?: () => Promise<void>
  /** A household `member`: no Restore and no Delete forever (design 9.6). */
  readOnly: boolean
  /** A write runs: the buttons are off. */
  busy: boolean
}

function whenOf(iso: string | null, language: Language): string {
  const date = iso ? new Date(iso) : undefined
  return date && !Number.isNaN(date.getTime()) ? formatDate(date, language) : ''
}

/**
 * One line of the "Rejected" list of the "Missing names" page (catalog
 * templates design 9.6; plan PRs M2 and M2b): the name the row has, the
 * empty language, the rejected text, where it came from (who sent it, or
 * the template), when it was rejected, Restore, and for an AI suggestion
 * "Delete forever".
 *
 * The buttons are named after the row AND the language ("Restore the
 * suggestion for the TW name of Milk"), because the list holds many lines.
 */
export function RejectedSuggestionLine({
  row,
  ownerName,
  onRestore,
  onDelete,
  readOnly,
  busy,
}: RejectedSuggestionLineProps) {
  const { t } = useTranslation()
  const appLanguage = useAppLanguage()
  const { line } = row
  const ai = 'suggestion' in row ? row.suggestion : undefined
  const template = 'rejection' in row ? row.rejection : undefined
  const text = ai?.text ?? template?.text ?? ''
  const language = t(`missingNames.language.${line.missing}`)
  const isUnit = line.kind === 'unit'
  const name = isUnit
    ? t('missingNames.unitName', {
        unit: line.existing,
        field: t(`missingNames.unitField.${line.field}`),
        item: ownerName ?? '',
      })
    : line.existing
  const nameClass = line.kind === 'vendor' ? 'normal-case' : 'capitalize'
  const when = whenOf(
    ai ? ai.rejectedAt : (template?.rejectedAt ?? null),
    appLanguage,
  )

  let origin: string
  if (ai) {
    origin = ai.by
      ? t('missingNames.sentBy', { name: ai.by })
      : t('missingNames.sentByGone')
  } else {
    origin = t('missingNames.fromTemplate')
  }
  let rejected = ''
  if (when !== '') {
    rejected = template?.by
      ? t('missingNames.rejectedByOn', { name: template.by, date: when })
      : t('missingNames.rejectedOn', { date: when })
  }

  return (
    <li className="space-y-1 px-4 py-3">
      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className={cn('font-medium break-words', nameClass)}>
          {line.existing}
        </span>
        <span className="text-sm text-foreground-muted">
          {t('missingNames.missing', { language })}
        </span>
      </div>
      {isUnit && (
        <p className="text-sm text-foreground-muted">
          {t(`missingNames.unitOf.${line.field}`, { item: ownerName ?? '' })}
        </p>
      )}
      <p className="text-sm">
        <span className="text-foreground-muted">
          {t('missingNames.rejectedText')}
        </span>
        <span className={nameClass}>{text}</span>
      </p>
      <p className="text-sm text-foreground-muted">
        {origin}
        {rejected !== '' && (
          <>
            {' · '}
            {rejected}
          </>
        )}
      </p>
      {!readOnly && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            size="sm"
            variant="neutral-outline"
            disabled={busy}
            aria-label={t(
              ai
                ? 'missingNames.restoreLabel'
                : 'missingNames.restoreProposalLabel',
              { language, name },
            )}
            onClick={onRestore}
          >
            {t('missingNames.restore')}
          </Button>
          {ai && onDelete && (
            <DeleteButton
              disabled={busy}
              buttonSize="sm"
              buttonAriaLabel={t('missingNames.deleteForeverLabel', {
                language,
                name,
              })}
              trigger={
                <>
                  <Trash2 />
                  {t('missingNames.deleteForever')}
                </>
              }
              dialogTitle={t('missingNames.deleteForeverTitle')}
              dialogDescription={t('missingNames.deleteForeverDescription', {
                text,
              })}
              confirmLabel={t('missingNames.deleteForever')}
              onDelete={onDelete}
            />
          )}
        </div>
      )}
    </li>
  )
}
