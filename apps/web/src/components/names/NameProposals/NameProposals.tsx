// The name proposals of an EMPTY language field, in a dropdown under the
// field (catalog templates plan PR M2c; owner clarification of #636,
// 2026-12-13: "render suggestions in dropdown so that the suggestions won't
// take too much space").
//
// The proposals of a field come from `useNameProposals`
// (`hooks/useNameProposals.ts`): the stored PENDING AI suggestion (cloud
// only) and the template proposal (`lib/nameProposals.ts`). This module
// shows them:
//
// - `NameProposalOption`: one option. Its text, its source ("AI: Bea",
//   "Template", or "AI: Bea · Template" when both texts are the same) and,
//   for an AI suggestion that came after the person typed, a "New" badge.
// - `useProposalCombobox`: the shared combobox (`useSuggestionCombobox`)
//   with the proposals as its rows, and optionally a search list of its own
//   below them (the template list of a name, the unit list of a unit). With
//   both, each part is a group with a heading. With no proposals the rows
//   and the options are exactly the search list's, as before.
//
// The rules:
//
// | When | What |
// |---|---|
// | the field gets the focus (a click, Tab) | the list opens when it has proposals |
// | the focus of `autoFocus` on mount | the list stays closed: it would push the page down before the person did anything |
// | a click on the field (also one that has the focus already) | the list opens |
// | ArrowDown, ArrowUp | the list opens (the shared combobox) |
// | a click, or Enter on the highlighted option | its text goes into the field. Nothing is saved: the page's own Save saves it |
// | the person typed in the field, then a NEW AI suggestion arrived (a live `CATALOG` event) | its option gets "New", and a cue under the field says so; the field names the cue in `aria-describedby`. A pick of the AI option clears it |
// | a read-only field (a household member) | no list (`enabled: false`) |
//
// The field is never filled before the person picks.
import {
  type FocusEvent,
  type KeyboardEventHandler,
  type ReactNode,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import {
  type SuggestionCombobox,
  useSuggestionCombobox,
} from '@/components/shared/SuggestionList'
import { badgeVariants } from '@/components/ui/badge'
import type { NameProposal } from '@/lib/nameProposals'
import { cn } from '@/lib/utils'
import type { NameLanguage } from '@/types'

/** The source line of a proposal: "AI: Bea", "Template", or both. */
export function useProposalSource(): (proposal: NameProposal) => string {
  const { t } = useTranslation()
  return (proposal) => {
    const ai = proposal.by
      ? t('missingNames.source.ai', { name: proposal.by })
      : t('missingNames.source.aiNoName')
    const template = t('missingNames.source.template')
    if (proposal.source === 'ai') return ai
    if (proposal.source === 'template') return template
    return `${ai} · ${template}`
  }
}

export interface NameProposalOptionProps {
  proposal: NameProposal
  /** The AI suggestion came after the person typed in the field */
  isNew?: boolean | undefined
  /** `capitalize` for item, tag, recipe, shelf and unit names; none for a vendor */
  textClassName?: string | undefined
}

/** One option of the dropdown: the text, its source, and maybe "New". */
export function NameProposalOption({
  proposal,
  isNew = false,
  textClassName,
}: NameProposalOptionProps) {
  const { t } = useTranslation()
  const source = useProposalSource()
  return (
    <span className="flex flex-wrap items-baseline gap-x-2">
      <span className={textClassName}>{proposal.text}</span>{' '}
      <span
        className="text-sm text-foreground-muted"
        data-proposal-source={proposal.source}
      >
        {source(proposal)}
      </span>
      {isNew && ' '}
      {isNew && (
        <span
          className={cn(
            badgeVariants({ variant: 'neutral-outline' }),
            'normal-case',
          )}
        >
          {t('common.nameProposals.newMark')}
        </span>
      )}
    </span>
  )
}

/** A row of the merged list: a proposal, or a row of the search list. */
type Row<T> =
  | { type: 'proposal'; proposal: NameProposal }
  | { type: 'search'; row: T }

/** The caller's own search list (the template rows, the unit rows). */
export interface ProposalSearchList<T> {
  rows: readonly T[]
  /** `false`: the search part is off (no right to use it) */
  enabled: boolean
  /** Its accessible name, and its group heading next to proposals */
  label: string
  rowKey: (row: T) => string
  renderRow: (row: T) => ReactNode
  onPick: (row: T) => void
}

export interface UseProposalComboboxOptions<T> {
  /** The proposals of this field's language; `undefined` or `[]`: none */
  proposals: readonly NameProposal[] | undefined
  /** The language of the field: the listbox is named after it */
  language: NameLanguage
  /** `false`: no proposals (a read-only field) */
  enabled: boolean
  /**
   * A proposal was picked: put its text in the field. The proposal itself
   * comes second, so a form can remember an AI pick (`useNameProposalFills`)
   */
  onPickProposal: (text: string, proposal: NameProposal) => void
  /** See `NameProposalOptionProps.textClassName` */
  textClassName?: string | undefined
  /** A search list of the field's own, below the proposals */
  search?: ProposalSearchList<T> | undefined
  /** The caller's own key handler */
  onKeyDown?: KeyboardEventHandler<HTMLInputElement> | undefined
}

export interface ProposalCombobox {
  /** Open the list (the person typed) */
  open: () => void
  /**
   * The person typed in the field (not a pick). The first call remembers
   * the AI suggestion there was, so a later one is "New".
   */
  typed: () => void
  /** Props for the input. `aria-describedby` names the "New" cue */
  inputProps: SuggestionCombobox['inputProps']
  /** The list and the cue, for the field's `suggestions` slot */
  suggestions: ReactNode
  /** A new AI suggestion came after the person typed */
  hasNew: boolean
}

/** The AI proposal of a list, if any (`ai` or `both`). */
function aiOf(
  proposals: readonly NameProposal[] | undefined,
): NameProposal | undefined {
  return proposals?.find((proposal) => proposal.source !== 'template')
}

/**
 * The combobox of one name input with its proposals (and maybe a search
 * list). See the header for the rules.
 */
export function useProposalCombobox<T = never>({
  proposals,
  language,
  enabled,
  onPickProposal,
  textClassName,
  search,
  onKeyDown,
}: UseProposalComboboxOptions<T>): ProposalCombobox {
  const { t } = useTranslation()
  const cueId = useId()
  const shownProposals = enabled ? (proposals ?? []) : []
  const hasProposals = shownProposals.length > 0

  // The AI suggestion there was when the person first typed, or last picked
  // the AI option: `undefined` until then (nothing is "New" before typing),
  // `null` when there was none
  const [seen, setSeen] = useState<string | null | undefined>(undefined)
  const aiKey = aiOf(shownProposals)?.suggestionKey ?? null
  const hasNew = seen !== undefined && aiKey !== null && aiKey !== seen

  // The focus that `autoFocus` gives on mount comes before the effects run:
  // that one does not open the list
  const mounted = useRef(false)
  useEffect(() => {
    mounted.current = true
  }, [])

  const searchRows = search?.enabled ? search.rows : undefined
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new list only when the proposals or the search rows change
  const rows = useMemo<Row<T>[]>(
    () => [
      ...shownProposals.map((proposal) => ({
        type: 'proposal' as const,
        proposal,
      })),
      ...(searchRows ?? []).map((row) => ({ type: 'search' as const, row })),
    ],
    [proposals, enabled, searchRows],
  )
  const both = hasProposals && (searchRows?.length ?? 0) > 0
  const proposalsLabel = t('common.nameProposals.label', {
    language: t(`common.nameLanguages.${language}`),
  })

  const combobox = useSuggestionCombobox<Row<T>>({
    rows,
    enabled: hasProposals || search?.enabled === true,
    label: hasProposals ? proposalsLabel : (search?.label ?? proposalsLabel),
    rowKey: (row) =>
      row.type === 'proposal'
        ? // Two template proposals (罐: can, jar) share a source
          `proposal:${row.proposal.source}:${row.proposal.text}`
        : `search:${search?.rowKey(row.row) ?? ''}`,
    renderRow: (row) =>
      row.type === 'proposal' ? (
        <NameProposalOption
          proposal={row.proposal}
          isNew={hasNew && row.proposal.source !== 'template'}
          textClassName={textClassName}
        />
      ) : (
        search?.renderRow(row.row)
      ),
    groupLabel: both
      ? (row) => (row.type === 'proposal' ? proposalsLabel : search?.label)
      : undefined,
    onPick: (row) => {
      if (row.type === 'search') {
        search?.onPick(row.row)
        return
      }
      // A pick of the AI option: the suggestion is seen now
      if (row.proposal.source !== 'template') setSeen(aiKey)
      onPickProposal(row.proposal.text, row.proposal)
    },
    onKeyDown,
  })

  const ownFocus = combobox.inputProps.onFocus
  const inputProps: SuggestionCombobox['inputProps'] = {
    ...combobox.inputProps,
    ...(hasProposals
      ? {
          onFocus: (e: FocusEvent<HTMLInputElement>) => {
            ownFocus?.(e)
            if (mounted.current) combobox.open()
          },
          // A click on a field that already has the focus (the `autoFocus`
          // of an Info tab) gives no focus event: it opens the list too
          onClick: () => combobox.open(),
        }
      : {}),
    ...(hasNew ? { 'aria-describedby': cueId } : {}),
  }

  return {
    open: combobox.open,
    typed: () => {
      if (seen === undefined) setSeen(aiKey)
    },
    inputProps,
    suggestions: (
      <>
        {combobox.suggestions}
        {hasNew && (
          <p
            id={cueId}
            data-new-suggestion
            className="mt-1 flex flex-wrap items-center gap-1 text-xs"
          >
            <span
              className={cn(
                badgeVariants({ variant: 'neutral-outline' }),
                'normal-case',
              )}
            >
              {t('common.nameProposals.newMark')}
            </span>{' '}
            <span>{t('common.nameProposals.newCue')}</span>
          </p>
        )}
      </>
    ),
    hasNew,
  }
}
