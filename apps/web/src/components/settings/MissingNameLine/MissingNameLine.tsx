import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { type MissingName, templateProposals } from '@/lib/missingNames'
import { cn } from '@/lib/utils'

/** One proposal of a line: the AI suggestion, the template, or both. */
interface Proposal {
  /** `ai`, `template`, or `both` when the two texts are the same */
  source: 'ai' | 'template' | 'both'
  text: string
}

interface MissingNameLineProps {
  line: MissingName
  /** A unit line: the shown name of its item (`useDisplayName`). */
  ownerName?: string | undefined
  /**
   * The text field. Starts as the AI text, else the ONE template text
   * (empty when the template has two: the person picks).
   */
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
   * field: its line gets a "New" mark, and the field names that line in its
   * description. The field keeps what the person typed.
   */
  newSuggestion?: boolean | undefined
  /** A household `member`: no field, no buttons (design 8). */
  readOnly: boolean
}

function sameText(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

/**
 * One line of the "Missing names" page (catalog templates design 8): the
 * name the row has, the empty language, the proposals, a text field, and
 * Approve / Reject.
 *
 * Phase 2 (design 9.6, plan PR M2; owner review of #636, 2026-12-13): every
 * proposal is a VISIBLE line with its source (a stored AI suggestion, "AI:
 * Bea", and the template proposal, "Template"), so the whole page can be
 * read at a glance with no extra click per entry. The field starts with the
 * AI text, else the template text. A proposal whose text is not in the field
 * has a **Use** button that puts it there (also the way back after typing).
 * With the same text, one line names both sources. A unit with a TW name
 * of two rows (罐: can, jar) shows two template lines, each with its own
 * **Use**, and its field starts empty, so the person picks one (owner
 * request of 2026-12-31). A dropdown is for the
 * single name fields elsewhere (plan PR M2c), not for this page.
 *
 * Every control is named after the row AND the language ("TW name of
 * Milk"), because a page holds many lines with the same buttons. A unit
 * line names its item too ("bottle, the package unit of Juice").
 *
 * Item, tag, recipe, shelf and unit names are shown with `capitalize`; a
 * vendor name is shown as stored (the Name Display Convention).
 *
 * While a write of the page runs, the page's form lock makes the field read
 * only and the buttons off (`FormLockProvider` in `names.tsx`).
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
}: MissingNameLineProps) {
  const { t } = useTranslation()
  const aiLineId = useId()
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

  // Most lines have one template proposal; a unit with a TW name of two
  // rows has two (罐: "can", then "jar")
  const templateTexts = rejected ? [] : templateProposals(line)
  const aiText = line.suggestion?.text
  const same =
    aiText === undefined
      ? -1
      : templateTexts.findIndex((text) => sameText(aiText, text))
  const proposals: Proposal[] = []
  if (aiText !== undefined) {
    proposals.push({ source: same >= 0 ? 'both' : 'ai', text: aiText })
  }
  templateTexts.forEach((text, index) => {
    if (index !== same) proposals.push({ source: 'template', text })
  })
  const isAi = (proposal: Proposal) => proposal.source !== 'template'
  // Two template Use buttons need two names: each names its text
  const manyTemplates =
    proposals.filter((proposal) => proposal.source === 'template').length > 1
  const labelOfUse = (proposal: Proposal) =>
    isAi(proposal)
      ? t('missingNames.useAiLabel', { language, name })
      : manyTemplates
        ? t('missingNames.useTemplateTextLabel', {
            language,
            name,
            text: proposal.text,
          })
        : t('missingNames.useTemplateLabel', { language, name })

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
  const proposalLabel = t('missingNames.proposal').trimEnd()
  const labelSpace = proposalLabel.endsWith('：') ? '' : ' '
  const showNew = newSuggestion && aiText !== undefined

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
              key={`${proposal.source}:${proposal.text}`}
              className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
            >
              <p
                id={isAi(proposal) ? aiLineId : undefined}
                data-proposal-line={proposal.source}
              >
                <span className="text-foreground-muted">
                  {/* The label holds its own colon: "Proposal:" / 「候選詞：」 */}
                  {proposalLabel}
                </span>
                {/* Text nodes, not CSS, keep the words apart for a screen
                    reader: the field's description reads this line. A
                    full-width colon needs no space after it. */}
                {labelSpace}
                <span className={nameClass}>{proposal.text}</span>{' '}
                <span className="text-foreground-muted">
                  ·{' '}
                  <span data-proposal-source={proposal.source}>
                    {sourceLabel(proposal.source)}
                  </span>
                </span>
                {showNew && isAi(proposal) && (
                  <>
                    {' '}
                    <span
                      data-new-suggestion
                      className={cn(
                        badgeVariants({ variant: 'neutral-outline' }),
                        'normal-case',
                      )}
                    >
                      {t('missingNames.newMark')}
                    </span>
                  </>
                )}
              </p>
              {!readOnly && !sameText(value, proposal.text) && (
                <Button
                  size="xs"
                  variant="neutral-outline"
                  aria-label={labelOfUse(proposal)}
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
              aria-describedby={showNew ? aiLineId : undefined}
              value={value}
              onChange={(e) => onChange(e.target.value)}
            />
          </div>
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={value.trim() === ''}
              aria-label={t('missingNames.approveLabel', { language, name })}
              onClick={onApprove}
            >
              {t('missingNames.approve')}
            </Button>
            {proposals.length > 0 && (
              <Button
                size="sm"
                variant="neutral-outline"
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
