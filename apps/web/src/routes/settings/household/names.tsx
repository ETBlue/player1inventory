import { createFileRoute } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HouseholdPageTitle } from '@/components/settings/HouseholdPageTitle'
import { MissingNameLine } from '@/components/settings/MissingNameLine'
import { EmptyState } from '@/components/shared/EmptyState'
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
  useApproveMissingName,
  useMissingNames,
} from '@/hooks/useMissingNames'
import { usePermissions } from '@/hooks/usePermissions'
import {
  MISSING_NAME_KINDS,
  type MissingName,
  type MissingNameKind,
} from '@/lib/missingNames'
import { compareNames } from '@/lib/nameCollator'
import { showSaveError } from '@/lib/saveError'
import { useTemplate } from '@/lib/templateLoader'
import type { NameLanguage } from '@/types'

// The "Missing names" page (catalog templates design 8; plan PR T3, task
// T3.2). Both modes. It lists every catalog row with a name in one language
// only, in both directions, with the template's proposal for the empty one.
//
// - Approve writes the typed text (the proposal at first) into the EMPTY
//   language only, through the existing update hooks (`useMissingNames.ts`).
// - Reject hides the proposal for this visit. Nothing is stored (phase 1);
//   the stored "Rejected" list comes with phase 2 (design 9.6).
// - "Approve all shown" saves the shown lines that have a text, one write
//   per row, at most `CLOUD_BULK_LIMIT` (50) per click in cloud.
// - A household `member` sees the list read only (`settings.catalogReadOnly`).
export const Route = createFileRoute('/settings/household/names')({
  component: MissingNamesPage,
})

type KindFilter = 'all' | MissingNameKind
type LanguageFilter = 'all' | NameLanguage

export function MissingNamesPage() {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/settings')
  const { mode } = useDataMode()
  const appLanguage = useAppLanguage()
  const displayName = useDisplayName()
  const template = useTemplate()
  const { data, isLoading, isError } = useMissingNames(template)
  const { canEditCatalog, roleKnown } = usePermissions()
  const approve = useApproveMissingName()

  const [kind, setKind] = useState<KindFilter>('all')
  const [language, setLanguage] = useState<LanguageFilter>('all')
  // What the person typed, by line key. A line with no draft shows its
  // proposal (or nothing after Reject).
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const [rejected, setRejected] = useState<ReadonlySet<string>>(new Set())
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')

  const readOnly = !canEditCatalog
  const textOf = (line: MissingName) =>
    drafts[line.key] ?? (rejected.has(line.key) ? '' : (line.proposal ?? ''))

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

  /** Saves the lines one by one. Stops at the first failure. */
  const approveLines = async (lines: MissingName[]): Promise<number> => {
    setBusy(true)
    setStatus('')
    let saved = 0
    try {
      for (const line of lines) {
        await approve(line, textOf(line))
        saved += 1
      }
    } catch (err) {
      showSaveError(err, { catalog: true })
    } finally {
      setBusy(false)
    }
    return saved
  }

  const sayDone = (saved: number, left: number) => {
    if (saved === 0) return
    const parts = [t('missingNames.saved', { count: saved })]
    if (left > 0) parts.push(t('missingNames.moreLeft', { count: left }))
    setStatus(parts.join(' '))
  }

  const ready = shown.filter((line) => textOf(line).trim() !== '')
  const withProposal = shown.filter(
    (line) => line.proposal !== undefined && !rejected.has(line.key),
  )

  const handleApproveAll = async () => {
    const batch = approveBatch(ready, mode)
    const saved = await approveLines(batch)
    // Only a full batch leaves more for the next click; a failure says why
    sayDone(saved, saved === batch.length ? ready.length - batch.length : 0)
  }

  const handleRejectAll = () => {
    const keys = withProposal.map((line) => line.key)
    setRejected((before) => new Set([...before, ...keys]))
    setDrafts((before) => {
      const next = { ...before }
      for (const key of keys) delete next[key]
      return next
    })
  }

  const handleReject = (line: MissingName) => {
    setRejected((before) => new Set([...before, line.key]))
    setDrafts(({ [line.key]: _dropped, ...rest }) => rest)
  }

  let body: React.ReactNode
  if (!data && isError) {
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
                ownerName={
                  line.ownerNames
                    ? displayName({ names: line.ownerNames })
                    : undefined
                }
                value={textOf(line)}
                onChange={(value) =>
                  setDrafts((before) => ({ ...before, [line.key]: value }))
                }
                onApprove={async () => sayDone(await approveLines([line]), 0)}
                onReject={() => handleReject(line)}
                rejected={rejected.has(line.key)}
                readOnly={readOnly}
                busy={busy}
              />
            ))}
          </ul>
        </section>
      )
    })
  }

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
        {!readOnly && shown.length > 0 && (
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
              onClick={handleRejectAll}
            >
              {t('missingNames.rejectAll')}
            </Button>
          </div>
        )}
        <output className="block px-4 text-sm empty:hidden">{status}</output>
        {body}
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
