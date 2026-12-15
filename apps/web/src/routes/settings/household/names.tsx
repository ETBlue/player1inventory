import { createFileRoute } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HouseholdPageTitle } from '@/components/settings/HouseholdPageTitle'
import { MissingNameLine } from '@/components/settings/MissingNameLine'
import { RejectedSuggestionLine } from '@/components/settings/RejectedSuggestionLine'
import { EmptyState } from '@/components/shared/EmptyState'
import { FormLockProvider, useFormLock } from '@/components/shared/FormLock'
import { LoadingSpinner } from '@/components/shared/LoadingSpinner'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { SectionHeading } from '@/components/shared/SectionHeading'
import { Toolbar } from '@/components/shared/Toolbar'
import { Button } from '@/components/ui/button'
import { useAppNavigation } from '@/hooks/useAppNavigation'
import { useDataMode } from '@/hooks/useDataMode'
import { useAppLanguage, useDisplayName } from '@/hooks/useDisplayName'
import {
  approveBatch,
  useApproveMissingNames,
  useMissingNames,
} from '@/hooks/useMissingNames'
import type { NameProposalToReject } from '@/hooks/useNameProposalRejections'
import {
  useNameProposalRejections,
  useNameProposalRejectionWrites,
} from '@/hooks/useNameProposalRejections'
import {
  useNameSuggestions,
  useNameSuggestionWrites,
} from '@/hooks/useNameSuggestions'
import { usePermissions } from '@/hooks/usePermissions'
import type { NameProposalRejectionView } from '@/lib/missingNames'
import {
  catalogKindOfLine,
  MISSING_NAME_KINDS,
  type MissingName,
  type MissingNameKind,
  type RejectedProposal,
  type RejectedSuggestion,
  rejectedProposals,
  rejectedSuggestions,
  withoutRejectedProposals,
  withSuggestions,
} from '@/lib/missingNames'
import { compareNames } from '@/lib/nameCollator'
import { showSaveError } from '@/lib/saveError'
import { useTemplate } from '@/lib/templateLoader'
import type { NameLanguage } from '@/types'

// The "Missing names" page (catalog templates design 8; plan PR T3, task
// T3.2). Both modes. It lists every catalog row with a name in one language
// only, in both directions, with the template's proposal for the empty one.
//
// - Approve writes the typed text (the AI suggestion or the proposal at
//   first) into the EMPTY language only (`useApproveMissingNames`): local
//   through the existing update hooks, cloud through ONE `applyNames` call
//   (design 9.4, 9.6; plan PR M2), template proposals included.
// - Reject stores the rejected TEMPLATE proposal (plan PR M2b: cloud
//   `rejectNameProposals`, local Dexie v27) and, in cloud, rejects the
//   stored AI suggestion (`rejectNameSuggestions`). A stored rejection
//   hides that text until someone restores it.
// - "Approve all shown" saves the shown lines that have a text: every line
//   in local mode, at most `CLOUD_BULK_LIMIT` (500, one `applyNames`) per
//   click in cloud. Fills that someone else made first are counted.
// - "Waiting" (the default: proposals and pending suggestions) and
//   "Rejected" (both modes since plan PR M2b): the rejected template
//   proposals with Restore, and in cloud the rejected AI suggestions with
//   Restore and "Delete forever" (kept until someone deletes them, plan PR
//   M1b). A Restore that answers 0 says why.
// - A household `member` sees both lists read only
//   (`settings.catalogReadOnly`).
export const Route = createFileRoute('/settings/household/names')({
  component: MissingNamesPage,
})

type KindFilter = 'all' | MissingNameKind
type LanguageFilter = 'all' | NameLanguage
type StateFilter = 'waiting' | 'rejected'

const NO_REJECTIONS: NameProposalRejectionView[] = []

export function MissingNamesPage() {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/settings')
  const { mode } = useDataMode()
  const isCloud = mode === 'cloud'
  const appLanguage = useAppLanguage()
  const displayName = useDisplayName()
  const template = useTemplate()
  const { data: catalogLines, isLoading, isError } = useMissingNames(template)
  const pending = useNameSuggestions('pending')
  const rejectedList = useNameSuggestions('rejected')
  const rejections = useNameProposalRejections()
  const { canEditCatalog, roleKnown } = usePermissions()
  const approveMany = useApproveMissingNames()
  const { reject, restore, deleteForever } = useNameSuggestionWrites()
  const proposalWrites = useNameProposalRejectionWrites()
  // A failed read of the rejections shows every proposal, as before PR M2b
  const rejectionRows =
    rejections.data ?? (rejections.isError ? NO_REJECTIONS : undefined)

  const [view, setView] = useState<StateFilter>('waiting')
  const [kind, setKind] = useState<KindFilter>('all')
  const [language, setLanguage] = useState<LanguageFilter>('all')
  // What the person typed, by line key. A line with no draft shows its AI
  // suggestion, else its template proposal (or nothing after Reject).
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  // The AI suggestion each line held (`id:text`, or `null`) when the person
  // first typed in it, or last picked from its list. A suggestion that is
  // not this one arrived live after the typing: it is "New" (owner review
  // of #636).
  const [seenAtTyping, setSeenAtTyping] = useState<
    Record<string, string | null>
  >({})
  // Lines whose template proposal was just rejected: hidden at once, before
  // the stored rejections are read again (and shown again when the write
  // fails)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())
  // Pending suggestions rejected or approved here: hidden from Waiting at
  // once, before the list is read again. Only the Waiting list reads it: a
  // rejected one must show in Rejected (which is read again after the write)
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set())
  // The page's form lock: from the press of Approve, Reject, Restore or
  // Delete forever until the write settles, every field of the list is read
  // only and every button of the list is off (design guide, *Patterns ›
  // Forms*, *While a save runs*). The filters above the list stay free.
  const lock = useFormLock()
  const busy = lock.locked
  const [status, setStatus] = useState('')

  const readOnly = !canEditCatalog
  const showRejected = view === 'rejected'

  const data = useMemo(() => {
    // No template proposal before the rejections are known, so a rejected
    // text never shows for a moment
    if (!catalogLines || !rejectionRows) return undefined
    const live = (pending.data ?? []).filter((s) => !gone.has(s.id))
    return withSuggestions(
      withoutRejectedProposals(catalogLines, rejectionRows),
      live,
    )
  }, [catalogLines, rejectionRows, pending.data, gone])

  // The Rejected list: the AI suggestions (cloud), then the template
  // proposals, in one list sorted by the row's name below
  const rejectedRows = useMemo(() => {
    if (!catalogLines || !rejectedList.data || !rejections.data) {
      return undefined
    }
    return [
      ...rejectedSuggestions(catalogLines, rejectedList.data),
      ...rejectedProposals(catalogLines, rejections.data),
    ]
  }, [catalogLines, rejectedList.data, rejections.data])
  const rejectedError = rejectedList.isError || rejections.isError

  const textOf = (line: MissingName) =>
    drafts[line.key] ??
    (hidden.has(line.key) ? '' : (line.suggestion?.text ?? line.proposal ?? ''))

  const shown = useMemo(
    () =>
      (data ?? [])
        .filter(
          (line) =>
            (kind === 'all' || line.kind === kind) &&
            (language === 'all' || line.missing === language),
        )
        .sort((a, b) => compareNames(a.existing, b.existing, appLanguage)),
    [data, kind, language, appLanguage],
  )

  const shownRejected = useMemo(
    () =>
      (rejectedRows ?? [])
        .filter(
          ({ line }) =>
            (kind === 'all' || line.kind === kind) &&
            (language === 'all' || line.missing === language),
        )
        .sort((a, b) =>
          compareNames(a.line.existing, b.line.existing, appLanguage),
        ),
    [rejectedRows, kind, language, appLanguage],
  )

  const sayDone = (saved: number, left: number, skipped: number) => {
    const parts: string[] = []
    if (saved > 0) parts.push(t('missingNames.saved', { count: saved }))
    if (skipped > 0) {
      parts.push(t('missingNames.filledMeanwhile', { count: skipped }))
    }
    if (left > 0) parts.push(t('missingNames.moreLeft', { count: left }))
    if (parts.length > 0) setStatus(parts.join(' '))
  }

  /**
   * Saves the lines (`useApproveMissingNames`). Never rejects. Run it
   * inside `lock.run`.
   */
  const approveLines = async (lines: MissingName[]) => {
    setStatus('')
    const result = await approveMany(
      lines.map((line) => ({ line, text: textOf(line) })),
    )
    if (result.error !== undefined) {
      showSaveError(result.error, { catalog: true })
    } else {
      // The server deleted the stored suggestions of these lines
      const ids = lines.flatMap((line) =>
        line.suggestion ? [line.suggestion.id] : [],
      )
      if (ids.length > 0) setGone((before) => new Set([...before, ...ids]))
    }
    return result
  }

  const ready = shown.filter((line) => textOf(line).trim() !== '')
  const withProposal = shown.filter(
    (line) =>
      line.suggestion !== undefined ||
      (line.proposal !== undefined && !hidden.has(line.key)),
  )

  const handleApproveAll = () =>
    lock.run(async () => {
      const batch = approveBatch(ready, mode)
      const result = await approveLines(batch)
      const done = result.saved + result.skipped
      // Only a full batch leaves more for the next click; a failure says why
      sayDone(
        result.saved,
        done === batch.length ? ready.length - batch.length : 0,
        result.skipped,
      )
    })

  const handleApprove = (line: MissingName) =>
    lock.run(async () => {
      const result = await approveLines([line])
      sayDone(result.saved, 0, result.skipped)
    })

  /**
   * Reject: stores the template proposals of these lines (both modes) and,
   * in cloud, rejects their stored suggestions, one call each.
   */
  const rejectLines = (lines: MissingName[]) =>
    lock.run(() => sendRejection(lines))

  const sendRejection = async (lines: MissingName[]) => {
    const keys = lines.map((line) => line.key)
    const ids = lines.flatMap((line) =>
      line.suggestion ? [line.suggestion.id] : [],
    )
    const proposals = lines.flatMap((line) =>
      line.proposal !== undefined && !hidden.has(line.key)
        ? [
            {
              kind: catalogKindOfLine(line) as NameProposalToReject['kind'],
              targetId: line.rowId,
              field: line.field,
              lang: line.missing,
              text: line.proposal,
            },
          ]
        : [],
    )
    const proposalKeys = lines
      .filter((line) => line.proposal !== undefined)
      .map((line) => line.key)
    setHidden((before) => new Set([...before, ...keys]))
    setDrafts((before) => {
      const next = { ...before }
      for (const key of keys) delete next[key]
      return next
    })
    setSeenAtTyping((before) => {
      const next = { ...before }
      for (const key of keys) delete next[key]
      return next
    })
    const sendIds = isCloud ? ids : []
    if (sendIds.length === 0 && proposals.length === 0) return
    setStatus('')
    setGone((before) => new Set([...before, ...sendIds]))
    const [aiResult, proposalResult] = await Promise.allSettled([
      sendIds.length > 0 ? reject(sendIds) : Promise.resolve(0),
      proposals.length > 0
        ? proposalWrites.reject(proposals)
        : Promise.resolve(0),
    ])
    if (aiResult.status === 'rejected') {
      // Not rejected: show the suggestions again
      setGone(
        (before) => new Set([...before].filter((id) => !sendIds.includes(id))),
      )
      showSaveError(aiResult.reason, { catalog: true })
    }
    if (proposalResult.status === 'rejected') {
      // Not stored: show the template proposals again
      setHidden(
        (before) =>
          new Set([...before].filter((key) => !proposalKeys.includes(key))),
      )
      if (aiResult.status !== 'rejected') {
        showSaveError(proposalResult.reason, { catalog: true })
      }
      setStatus(t('missingNames.rejectFailed'))
    }
    // Stored: the line stays hidden. The read of the rejections hides it for
    // good (a local live read can arrive a moment after the write); Restore
    // takes the line out of `hidden` again
  }

  const handleRestore = (row: RejectedSuggestion | RejectedProposal) =>
    lock.run(() => restoreRow(row))

  const restoreRow = async (row: RejectedSuggestion | RejectedProposal) => {
    setStatus('')
    try {
      if ('suggestion' in row) {
        const count = await restore([row.suggestion.id])
        // 0: the slot has a waiting suggestion, or the language is filled
        // now (plan PR M1b, option A). The row stays rejected
        if (count === 0) {
          setStatus(t('missingNames.restoreSkipped'))
          return
        }
        // Back in Waiting: show it there, even after a Reject in this visit
        setGone((before) => {
          const next = new Set(before)
          next.delete(row.suggestion.id)
          return next
        })
        setStatus(t('missingNames.restored'))
      } else {
        const count = await proposalWrites.restore([row.rejection.id])
        setStatus(
          t(
            count === 0
              ? 'missingNames.proposalRestoreGone'
              : 'missingNames.proposalRestored',
          ),
        )
      }
      setHidden((before) => {
        const next = new Set(before)
        next.delete(row.line.key)
        return next
      })
    } catch (err) {
      showSaveError(err, { catalog: true })
    }
  }

  /**
   * "Delete forever" of a rejected AI suggestion (plan PR M2b). A failure
   * rejects: `DeleteButton` shows `common.deleteFailed`.
   */
  const handleDeleteForever = async (row: RejectedSuggestion) => {
    await lock.run(async () => {
      setStatus('')
      const count = await deleteForever([row.suggestion.id])
      setStatus(
        t(count === 0 ? 'missingNames.deleteSkipped' : 'missingNames.deleted'),
      )
    })
  }

  const suggestionIdentity = (line: MissingName) =>
    line.suggestion ? `${line.suggestion.id}:${line.suggestion.text}` : null

  /** The field changed: typed, or a proposal picked from its list. */
  const handleChange = (line: MissingName, value: string) => {
    const identity = suggestionIdentity(line)
    const picked =
      line.suggestion !== undefined && value === line.suggestion.text
    setSeenAtTyping((before) =>
      // The first key, or a pick of the AI text: the suggestion is seen
      line.key in before && !picked
        ? before
        : { ...before, [line.key]: identity },
    )
    setDrafts((before) => ({ ...before, [line.key]: value }))
  }

  const isNewSuggestion = (line: MissingName) =>
    line.suggestion !== undefined &&
    drafts[line.key] !== undefined &&
    line.key in seenAtTyping &&
    seenAtTyping[line.key] !== suggestionIdentity(line)

  const ownerNameOf = (line: MissingName) =>
    line.ownerNames ? displayName({ names: line.ownerNames }) : undefined

  let body: React.ReactNode
  if (showRejected) {
    let list: React.ReactNode
    if (!rejectedRows && rejectedError) {
      list = <p className="px-4 text-sm">{t('missingNames.loadError')}</p>
    } else if (!rejectedRows) {
      list = <LoadingSpinner />
    } else if (shownRejected.length === 0) {
      list = (
        <EmptyState
          title={t('missingNames.rejectedEmpty.title')}
          description={t('missingNames.rejectedEmpty.description')}
        />
      )
    } else {
      list = MISSING_NAME_KINDS.map((k) => {
        const rows = shownRejected.filter((row) => row.line.kind === k)
        if (rows.length === 0) return null
        const headingId = `rejected-names-${k}`
        return (
          <section key={k} aria-labelledby={headingId}>
            <SectionHeading as="h2" id={headingId} className="mx-4 mb-1">
              {t(`missingNames.kinds.${k}`)} ({rows.length})
            </SectionHeading>
            <ul className="divide-y divide-accessory-default">
              {rows.map((row) =>
                'suggestion' in row ? (
                  <RejectedSuggestionLine
                    key={row.suggestion.id}
                    row={row}
                    ownerName={ownerNameOf(row.line)}
                    onRestore={() => handleRestore(row)}
                    onDelete={() => handleDeleteForever(row)}
                    readOnly={readOnly}
                    busy={busy}
                  />
                ) : (
                  <RejectedSuggestionLine
                    key={row.rejection.id}
                    row={row}
                    ownerName={ownerNameOf(row.line)}
                    onRestore={() => handleRestore(row)}
                    readOnly={readOnly}
                    busy={busy}
                  />
                ),
              )}
            </ul>
          </section>
        )
      })
    }
    body = list
  } else if (!data && isError) {
    body = <p className="px-4 text-sm">{t('missingNames.loadError')}</p>
  } else if (isLoading || !data) {
    body = <LoadingSpinner />
  } else if (data.length === 0) {
    body = (
      <EmptyState
        title={t('missingNames.empty.title')}
        description={t('missingNames.empty.description')}
      />
    )
  } else if (shown.length === 0) {
    body = (
      <EmptyState
        title={t('missingNames.emptyFiltered.title')}
        description={t('missingNames.emptyFiltered.description')}
      />
    )
  } else {
    body = MISSING_NAME_KINDS.map((k) => {
      const lines = shown.filter((line) => line.kind === k)
      if (lines.length === 0) return null
      const headingId = `missing-names-${k}`
      return (
        <section key={k} aria-labelledby={headingId}>
          <SectionHeading as="h2" id={headingId} className="mx-4 mb-1">
            {t(`missingNames.kinds.${k}`)} ({lines.length})
          </SectionHeading>
          <ul className="divide-y divide-accessory-default">
            {lines.map((line) => (
              <MissingNameLine
                key={line.key}
                line={line}
                ownerName={ownerNameOf(line)}
                value={textOf(line)}
                onChange={(value) => handleChange(line, value)}
                newSuggestion={isNewSuggestion(line)}
                onApprove={() => handleApprove(line)}
                onReject={() => rejectLines([line])}
                rejected={hidden.has(line.key)}
                readOnly={readOnly}
              />
            ))}
          </ul>
        </section>
      )
    })
  }

  const stateOptions: StateFilter[] = ['waiting', 'rejected']
  const kindOptions: KindFilter[] = ['all', ...MISSING_NAME_KINDS]
  const languageOptions: LanguageFilter[] = ['all', 'tw', 'en']
  const languageLabel = (value: LanguageFilter) =>
    value === 'all'
      ? t('missingNames.filter.all')
      : value === 'tw'
        ? t('missingNames.filter.missingTw')
        : t('missingNames.filter.missingEn')

  return (
    <div className="h-[100cqh] grid grid-rows-[auto_1fr]">
      <Toolbar>
        <div className="flex items-center gap-2">
          {/* Mobile only: on desktop the household sidebar has Back. */}
          <Button
            variant="neutral-ghost"
            size="icon"
            className="lg:hidden"
            aria-label={t('common.goBack')}
            onClick={goBack}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <h1>
            <HouseholdPageTitle current="/settings/household/names" />
          </h1>
        </div>
      </Toolbar>

      <div className="overflow-y-auto [container-type:size] space-y-3 pb-4">
        {roleKnown && readOnly && <ReadOnlyNote />}
        <div className="space-y-2 px-4 pt-3">
          <FilterGroup
            label={t('missingNames.filter.state')}
            options={stateOptions}
            value={view}
            onChange={(value) => {
              setView(value)
              setStatus('')
            }}
            labelOf={(value) => t(`missingNames.filter.${value}`)}
          />
          <FilterGroup
            label={t('missingNames.filter.kind')}
            options={kindOptions}
            value={kind}
            onChange={setKind}
            labelOf={(value) =>
              value === 'all'
                ? t('missingNames.filter.all')
                : t(`missingNames.kinds.${value}`)
            }
          />
          <FilterGroup
            label={t('missingNames.filter.language')}
            options={languageOptions}
            value={language}
            onChange={setLanguage}
            labelOf={languageLabel}
          />
        </div>
        {!showRejected && isCloud && pending.isError && (
          <p className="px-4 text-sm">
            {t('missingNames.suggestionsLoadError')}
          </p>
        )}
        <FormLockProvider lock={lock}>
          {!readOnly && !showRejected && shown.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4">
              <Button
                size="sm"
                disabled={busy || ready.length === 0}
                onClick={handleApproveAll}
              >
                {t('missingNames.approveAll')}
              </Button>
              <Button
                size="sm"
                variant="neutral-outline"
                disabled={busy || withProposal.length === 0}
                onClick={() => rejectLines(withProposal)}
              >
                {t('missingNames.rejectAll')}
              </Button>
            </div>
          )}
          <output className="block px-4 text-sm empty:hidden">{status}</output>
          {body}
        </FormLockProvider>
      </div>
    </div>
  )
}

/** One row of toggle buttons: a filter with one value picked. */
function FilterGroup<T extends string>({
  label,
  options,
  value,
  onChange,
  labelOf,
}: {
  label: string
  options: readonly T[]
  value: T
  onChange: (value: T) => void
  labelOf: (value: T) => string
}) {
  return (
    <fieldset className="flex flex-wrap items-center gap-1">
      <legend className="sr-only">{label}</legend>
      <span aria-hidden="true" className="mr-1 text-sm text-foreground-muted">
        {label}
      </span>
      {options.map((option) => (
        <Button
          key={option}
          size="xs"
          variant={option === value ? 'neutral' : 'neutral-outline'}
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {labelOf(option)}
        </Button>
      ))}
    </fieldset>
  )
}
