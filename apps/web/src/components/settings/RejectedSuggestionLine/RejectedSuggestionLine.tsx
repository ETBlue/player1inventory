import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/hooks/useDisplayName'
import { formatDate } from '@/lib/formatDate'
import type { RejectedSuggestion } from '@/lib/missingNames'
import { cn } from '@/lib/utils'

interface RejectedSuggestionLineProps {
  row: RejectedSuggestion
  /** A unit line: the shown name of its item (`useDisplayName`). */
  ownerName?: string | undefined
  onRestore: () => void
  /** A household `member`: no Restore button (design 9.6). */
  readOnly: boolean
  /** A write runs: Restore is off. */
  busy: boolean
}

/**
 * One line of the "Rejected" list of the "Missing names" page (catalog
 * templates design 9.6; plan PR M2): the name the row has, the empty
 * language, the rejected text, who sent it, when it was rejected, and
 * Restore, which moves it back to Waiting.
 *
 * Restore is named after the row AND the language ("Restore the suggestion
 * for the TW name of Milk"), because the list holds many lines.
 */
export function RejectedSuggestionLine({
  row,
  ownerName,
  onRestore,
  readOnly,
  busy,
}: RejectedSuggestionLineProps) {
  const { t } = useTranslation()
  const appLanguage = useAppLanguage()
  const { line, suggestion } = row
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
  const rejectedAt = suggestion.rejectedAt
    ? new Date(suggestion.rejectedAt)
    : undefined
  const when =
    rejectedAt && !Number.isNaN(rejectedAt.getTime())
      ? formatDate(rejectedAt, appLanguage)
      : ''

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
        <span className={nameClass}>{suggestion.text}</span>
      </p>
      <p className="text-sm text-foreground-muted">
        {suggestion.by
          ? t('missingNames.sentBy', { name: suggestion.by })
          : t('missingNames.sentByGone')}
        {when !== '' && (
          <>
            {' · '}
            {t('missingNames.rejectedOn', { date: when })}
          </>
        )}
      </p>
      {!readOnly && (
        <div className="pt-1">
          <Button
            size="sm"
            variant="neutral-outline"
            disabled={busy}
            aria-label={t('missingNames.restoreLabel', { language, name })}
            onClick={onRestore}
          >
            {t('missingNames.restore')}
          </Button>
        </div>
      )}
    </li>
  )
}
