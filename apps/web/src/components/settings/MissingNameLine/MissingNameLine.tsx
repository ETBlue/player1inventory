import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useSuggestionCombobox } from '@/components/shared/SuggestionList'
import { badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { MissingName } from '@/lib/missingNames'
import { cn } from '@/lib/utils'

/** One proposal of a line: the AI suggestion, the template, or both. */
interface Proposal {
  /** `ai`, `template`, or `both` when the two texts are the same */
  source: 'ai' | 'template' | 'both'
  text: string
  /** The AI suggestion came after the person started typing (see `isNew`) */
  isNew: boolean
}

interface MissingNameLineProps {
  line: MissingName
  /** A unit line: the shown name of its item (`useDisplayName`). */
  ownerName?: string | undefined
  /** The text field. Starts as the AI text, else the template text. */
  value: string
  onChange: (value: string) => void
  onApprove: () => void
  onReject: () => void
  /**
   * Reject was pressed: the template proposal is hidden for this visit
   * (the AI suggestion is rejected on the server and leaves the line).
   */
  rejected: boolean
  /**
   * The AI suggestion arrived (live) after the person started typing in this
   * field: its option gets a "New" mark, and a cue shows at the field. The
   * field keeps what the person typed.
   */
  newSuggestion?: boolean | undefined
  /** A household `member`: no field, no buttons (design 8). */
  readOnly: boolean
  /** A write runs: every control is off. */
  busy: boolean
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * One line of the "Missing names" page (catalog templates design 8): the
 * name the row has, the empty language, a text field, the proposals, and
 * Approve / Reject.
 *
 * Phase 2 (design 9.6, plan PR M2; owner review of #636, 2026-12-13): the
 * proposals (a stored AI suggestion, "AI: Bea", and the template proposal)
 * are a list under the field, the shared combobox of the Add Item name
 * (`useSuggestionCombobox`). It opens when the field gets the focus and
 * while the person types; a click or Enter on an option puts its text in
 * the field. Every option names its source. The list shows ALL proposals
 * (one or two), not only those that match the typed text: once the field
 * holds one proposal, a filter would hide the other one, which is exactly
 * the one the person may want to switch to.
 *
 * A muted line under the field names the source of the text in it ("AI:
 * Bea", "Template", nothing when typed by hand), so "Approve all shown" can
 * be checked without opening each list. A household member gets no field:
 * the proposals show as text lines.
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
  newSuggestion = false,
  readOnly,
  busy,
}: MissingNameLineProps) {
  const { t } = useTranslation()
  const sourceId = useId()
  const newId = useId()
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
  const nameClass = line.kind === 'vendor' ? 'normal-case' : 'capitalize'

  const templateText = rejected ? undefined : line.proposal
  const aiText = line.suggestion?.text
  const proposals = useMemo<Proposal[]>(() => {
    const list: Proposal[] = []
    const same =
      aiText !== undefined &&
      templateText !== undefined &&
      sameText(aiText, templateText)
    if (aiText !== undefined) {
      list.push({
        source: same ? 'both' : 'ai',
        text: aiText,
        isNew: newSuggestion,
      })
    }
    if (templateText !== undefined && !same) {
      list.push({ source: 'template', text: templateText, isNew: false })
    }
    return list
  }, [aiText, templateText, newSuggestion])

  const aiSource = line.suggestion?.by
    ? t('missingNames.source.ai', { name: line.suggestion.by })
    : t('missingNames.source.aiNoName')
  const templateSource = t(`missingNames.source.${line.source ?? 'template'}`)
  const sourceLabel = (source: Proposal['source']) =>
    source === 'ai'
      ? aiSource
      : source === 'template'
        ? templateSource
        : `${aiSource} · ${templateSource}`

  // The source of the text in the field: the proposal it equals, if any
  const current = proposals.find(
    (proposal) => value.trim() !== '' && sameText(proposal.text, value),
  )

  const combobox = useSuggestionCombobox<Proposal>({
    rows: proposals,
    enabled: !readOnly && proposals.length > 0,
    label: t('missingNames.proposalsLabel', { language, name }),
    rowKey: (proposal) => proposal.source,
    renderRow: (proposal) => (
      <span className="flex flex-wrap items-baseline gap-x-2">
        <span className={nameClass}>{proposal.text}</span>{' '}
        <span className="text-sm text-foreground-muted">
          {sourceLabel(proposal.source)}
        </span>
        {proposal.isNew && ' '}
        {proposal.isNew && (
          <span
            className={cn(
              badgeVariants({ variant: 'neutral-outline' }),
              'normal-case',
            )}
          >
            {t('missingNames.newMark')}
          </span>
        )}
      </span>
    ),
    onPick: (proposal) => onChange(proposal.text),
  })

  const describedBy = [
    current ? sourceId : undefined,
    newSuggestion ? newId : undefined,
  ]
    .filter(Boolean)
    .join(' ')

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
      {readOnly ? (
        proposals.map((proposal) => (
          <p key={proposal.source} className="text-sm">
            <span className="text-foreground-muted">
              {/* The label holds its own colon: "Proposal: " / 「建議：」 */}
              {t('missingNames.proposal')}
            </span>
            <span className={nameClass}>{proposal.text}</span>
            <span className="text-foreground-muted">
              {' · '}
              <span data-proposal-source={proposal.source}>
                {sourceLabel(proposal.source)}
              </span>
            </span>
          </p>
        ))
      ) : (
        <>
          {proposals.length === 0 && (
            <p className="text-sm text-foreground-muted">
              {t('missingNames.noProposal')}
            </p>
          )}
          <div className="flex flex-wrap items-start gap-2">
            <div className="min-w-0 flex-1 basis-48 space-y-1">
              <Input
                {...combobox.inputProps}
                aria-label={fieldLabel}
                aria-describedby={describedBy || undefined}
                value={value}
                disabled={busy}
                onFocus={() => combobox.open()}
                onChange={(e) => {
                  onChange(e.target.value)
                  combobox.open()
                }}
              />
              {combobox.suggestions}
              {current && (
                <p
                  id={sourceId}
                  data-field-source={current.source}
                  className="text-xs text-foreground-muted"
                >
                  {sourceLabel(current.source)}
                </p>
              )}
              {newSuggestion && (
                <p
                  id={newId}
                  data-new-suggestion
                  className="flex flex-wrap items-center gap-1 text-xs"
                >
                  <span
                    className={cn(
                      badgeVariants({ variant: 'neutral-outline' }),
                      'normal-case',
                    )}
                  >
                    {t('missingNames.newMark')}
                  </span>{' '}
                  <span>{t('missingNames.newSuggestionCue')}</span>
                </p>
              )}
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
        </>
      )}
    </li>
  )
}
