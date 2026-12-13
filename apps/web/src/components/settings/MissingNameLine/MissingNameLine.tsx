import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { MissingName } from '@/lib/missingNames'
import { cn } from '@/lib/utils'

/** One proposal of a line: the AI suggestion or the template proposal. */
interface Proposal {
  source: 'ai' | 'template'
  text: string
}

interface MissingNameLineProps {
  line: MissingName
  /** A unit line: the shown name of its item (`useDisplayName`). */
  ownerName?: string | undefined
  /** The text field. Starts as the proposal; empty after Reject. */
  value: string
  onChange: (value: string) => void
  onApprove: () => void
  onReject: () => void
  /**
   * Reject was pressed: the template proposal is hidden for this visit
   * (the AI suggestion is rejected on the server and leaves the line).
   */
  rejected: boolean
  /** A household `member`: no field, no buttons (design 8). */
  readOnly: boolean
  /** A write runs: every control is off. */
  busy: boolean
}

/**
 * One line of the "Missing names" page (catalog templates design 8): the
 * name the row has, the empty language, a text field, the proposal and its
 * source, and Approve / Reject.
 *
 * Phase 2 (design 9.6, plan PR M2): a line can hold a stored AI suggestion
 * ("AI: Bea") AND a template proposal. With two different texts, each gets
 * a **Use** button that puts its text in the field (`aria-pressed` says
 * which one is in the field now), so the person picks one. With the same
 * text, one proposal names both sources.
 *
 * Every control is named after the row AND the language ("TW name of
 * Milk"), because a page holds many lines with the same buttons. A unit
 * line names its item too ("bottle, the package unit of Juice").
 *
 * Item, tag, recipe, shelf and unit names are shown with `capitalize`; a
 * vendor name is shown as stored (the Name Display Convention).
 */
export function MissingNameLine({
  line,
  ownerName,
  value,
  onChange,
  onApprove,
  onReject,
  rejected,
  readOnly,
  busy,
}: MissingNameLineProps) {
  const { t } = useTranslation()
  const language = t(`missingNames.language.${line.missing}`)
  const isUnit = line.kind === 'unit'
  // The name the labels use: the row's name, or for a unit, the unit and
  // its item. The field's language is part of each label.
  const name = isUnit
    ? t('missingNames.unitName', {
        unit: line.existing,
        field: t(`missingNames.unitField.${line.field}`),
        item: ownerName ?? '',
      })
    : line.existing
  const fieldLabel = t('missingNames.fieldLabel', { language, name })
  const templateText = rejected ? undefined : line.proposal
  const proposals: Proposal[] = []
  if (line.suggestion)
    proposals.push({ source: 'ai', text: line.suggestion.text })
  if (templateText !== undefined) {
    const same =
      line.suggestion !== undefined &&
      line.suggestion.text.trim().toLowerCase() ===
        templateText.trim().toLowerCase()
    if (!same) proposals.push({ source: 'template', text: templateText })
  }
  const bothSources =
    line.suggestion !== undefined &&
    templateText !== undefined &&
    proposals.length === 1
  const canPick = !readOnly && proposals.length > 1
  const nameClass = line.kind === 'vendor' ? 'normal-case' : 'capitalize'
  const aiSource = line.suggestion?.by
    ? t('missingNames.source.ai', { name: line.suggestion.by })
    : t('missingNames.source.aiNoName')
  const sourceLabel = (proposal: Proposal) =>
    proposal.source === 'ai'
      ? bothSources
        ? `${aiSource} · ${t('missingNames.source.template')}`
        : aiSource
      : t(`missingNames.source.${line.source ?? 'template'}`)

  return (
    <li className="space-y-2 px-4 py-3">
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
      {proposals.length > 0
        ? proposals.map((proposal) => (
            <div
              key={proposal.source}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
            >
              <p>
                <span className="text-foreground-muted">
                  {/* The label holds its own colon: "Proposal: " / 「建議：」 */}
                  {t('missingNames.proposal')}
                </span>
                <span className={nameClass}>{proposal.text}</span>
                <span className="text-foreground-muted">
                  {' · '}
                  <span data-proposal-source={proposal.source}>
                    {sourceLabel(proposal)}
                  </span>
                </span>
              </p>
              {canPick && (
                <Button
                  size="xs"
                  variant="neutral-outline"
                  disabled={busy}
                  aria-pressed={value === proposal.text}
                  aria-label={t(
                    proposal.source === 'ai'
                      ? 'missingNames.useAiLabel'
                      : 'missingNames.useTemplateLabel',
                    { language, name },
                  )}
                  onClick={() => onChange(proposal.text)}
                >
                  {t('missingNames.use')}
                </Button>
              )}
            </div>
          ))
        : !readOnly && (
            <p className="text-sm text-foreground-muted">
              {t('missingNames.noProposal')}
            </p>
          )}
      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1 basis-48">
            <Input
              aria-label={fieldLabel}
              value={value}
              disabled={busy}
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={busy || value.trim() === ''}
              aria-label={t('missingNames.approveLabel', { language, name })}
              onClick={onApprove}
            >
              {t('missingNames.approve')}
            </Button>
            {proposals.length > 0 && (
              <Button
                size="sm"
                variant="neutral-outline"
                disabled={busy}
                aria-label={t('missingNames.rejectLabel', { language, name })}
                onClick={onReject}
              >
                {t('missingNames.reject')}
              </Button>
            )}
          </div>
        </div>
      )}
    </li>
  )
}
