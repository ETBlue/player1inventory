import { createFileRoute, Link, Navigate } from '@tanstack/react-router'
import { ArrowLeft } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { HouseholdPageTitle } from '@/components/settings/HouseholdPageTitle'
import { LinkSuggestionLine } from '@/components/settings/LinkSuggestionLine'
import { EmptyState } from '@/components/shared/EmptyState'
import { FilterGroup } from '@/components/shared/FilterGroup'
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
  type LinkSuggestionView,
  useLinkSuggestions,
  useLinkSuggestionWrites,
} from '@/hooks/useLinkSuggestions'
import { usePermissions } from '@/hooks/usePermissions'
import { useVendors } from '@/hooks/useVendors'
import { sortRowsByName } from '@/lib/catalogNameRows'
import { showSaveError } from '@/lib/saveError'
import { LINKS_MAX } from '@/types'

// The "Suggested links" page (vendor links design 4.7 and 4.8; plan PR
// V2b). Cloud only: an AI agent sends the suggestions through the MCP tool
// `suggest_links`, and local mode has no server, so local mode moves to
// `/settings/household`, like Members.
//
// - The suggestions are grouped by vendor, in the order of the vendor list.
//   `?vendor=<id>` (from the line on a vendor's Info tab) shows one vendor.
// - "Waiting" (the default): Add appends the link to the END of the
//   vendor's links (`acceptLinkSuggestions`), Reject moves it to Rejected.
//   "Add all shown" adds every shown row in one call (500 ids a call).
// - "Rejected": Restore moves it back to Waiting (0 when the vendor has the
//   address now), Delete forever deletes it with a confirm.
// - A skipped Add says why: the store has 10 links (the suggestion stays),
//   the store had the address already (the suggestion is gone), or the
//   suggestion was gone.
// - A household `member` sees both lists read only, with `ReadOnlyNote`.
// - Each row shows the host in bold and the full address
//   (`LinkSuggestionLine`): the one place where a read-only link shows its
//   address.
export const Route = createFileRoute('/settings/household/link-suggestions')({
  validateSearch: (search: Record<string, unknown>): { vendor?: string } =>
    typeof search.vendor === 'string' && search.vendor !== ''
      ? { vendor: search.vendor }
      : {},
  component: LinkSuggestionsRoute,
})

function LinkSuggestionsRoute() {
  const { mode } = useDataMode()
  const { vendor } = Route.useSearch()
  if (mode !== 'cloud') return <Navigate to="/settings/household" replace />
  return <LinkSuggestionsPage vendorId={vendor} />
}

type StateFilter = 'waiting' | 'rejected'

export function LinkSuggestionsPage({
  vendorId,
}: {
  vendorId?: string | undefined
}) {
  const { t } = useTranslation()
  const { goBack } = useAppNavigation('/settings')
  const appLanguage = useAppLanguage()
  const displayName = useDisplayName()
  const { data: vendors, isLoading: vendorsLoading } = useVendors()
  const pending = useLinkSuggestions('pending')
  const rejected = useLinkSuggestions('rejected')
  const { canEditCatalog, roleKnown } = usePermissions()
  const { accept, reject, restore, deleteForever } = useLinkSuggestionWrites()
  // From the press of a button until the write and its read settle, every
  // button of the list is off (design guide, *Patterns › Forms*, *While a
  // save runs*). The filter stays free.
  const lock = useFormLock()
  const busy = lock.locked
  const [view, setView] = useState<StateFilter>('waiting')
  const [status, setStatus] = useState('')

  const readOnly = !canEditCatalog
  const list = view === 'waiting' ? pending : rejected

  const filterVendor = vendorId
    ? vendors?.find((vendor) => vendor.id === vendorId)
    : undefined

  // The vendors with suggestions, in list order. A suggestion of a vendor
  // that is not in the list yet (the list loads) waits for it.
  const groups = useMemo(() => {
    if (!vendors || !list.data) return undefined
    const byVendor = new Map<string, LinkSuggestionView[]>()
    for (const row of list.data) {
      if (vendorId && row.vendorId !== vendorId) continue
      byVendor.set(row.vendorId, [...(byVendor.get(row.vendorId) ?? []), row])
    }
    return sortRowsByName(
      vendors.filter((vendor) => byVendor.has(vendor.id)),
      appLanguage,
    ).map((vendor) => ({
      vendor,
      name: displayName(vendor),
      rows: byVendor.get(vendor.id) ?? [],
    }))
  }, [vendors, list.data, vendorId, appLanguage, displayName])

  const shownIds = (groups ?? []).flatMap((group) =>
    group.rows.map((row) => row.id),
  )

  const run = (write: () => Promise<void>) =>
    lock.run(async () => {
      setStatus('')
      try {
        await write()
      } catch (err) {
        showSaveError(err, { catalog: true })
      }
    })

  const handleAdd = (ids: string[]) =>
    run(async () => {
      const result = await accept(ids)
      const count = (reason: string) =>
        result.skipped.filter((skip) => skip.reason === reason).length
      const parts: string[] = []
      if (result.added > 0) {
        parts.push(t('linkSuggestions.added', { count: result.added }))
      }
      const tooMany = count('LINKS_TOO_MANY')
      if (tooMany > 0) {
        parts.push(
          t('linkSuggestions.tooMany', { count: tooMany, max: LINKS_MAX }),
        )
      }
      const linked = count('ALREADY_LINKED')
      if (linked > 0) {
        parts.push(t('linkSuggestions.alreadyLinked', { count: linked }))
      }
      const gone = count('NOT_FOUND')
      if (gone > 0) parts.push(t('linkSuggestions.gone', { count: gone }))
      setStatus(parts.join(' '))
    })

  const handleReject = (id: string) =>
    run(async () => {
      await reject([id])
    })

  const handleRestore = (id: string) =>
    run(async () => {
      const count = await restore([id])
      setStatus(
        t(
          count === 0
            ? 'linkSuggestions.restoreSkipped'
            : 'linkSuggestions.restored',
        ),
      )
    })

  // A failure rejects: `DeleteButton` shows `common.deleteFailed`
  const handleDelete = async (id: string) => {
    await lock.run(async () => {
      setStatus('')
      const count = await deleteForever([id])
      setStatus(
        t(
          count === 0
            ? 'linkSuggestions.deleteSkipped'
            : 'linkSuggestions.deleted',
        ),
      )
    })
  }

  let body: React.ReactNode
  if (!groups && (list.isError || (!vendorsLoading && !vendors))) {
    body = <p className="px-4 text-sm">{t('linkSuggestions.loadError')}</p>
  } else if (!groups) {
    body = <LoadingSpinner />
  } else if (groups.length === 0) {
    const empty =
      view === 'waiting'
        ? 'linkSuggestions.empty'
        : 'linkSuggestions.rejectedEmpty'
    body = (
      <EmptyState
        title={t(`${empty}.title`)}
        description={t(`${empty}.description`)}
      />
    )
  } else {
    body = groups.map(({ vendor, name, rows }) => {
      const headingId = `link-suggestions-${vendor.id}`
      return (
        <section key={vendor.id} aria-labelledby={headingId}>
          {/* No `capitalize`: vendor names keep their own casing */}
          <SectionHeading
            as="h2"
            id={headingId}
            className="mx-4 mb-1 normal-case"
          >
            {name} ({rows.length})
          </SectionHeading>
          <ul className="divide-y divide-accessory-default">
            {rows.map((row) => (
              <LinkSuggestionLine
                key={row.id}
                suggestion={row}
                vendorName={name}
                state={view}
                readOnly={readOnly}
                busy={busy}
                onAdd={() => handleAdd([row.id])}
                onReject={() => handleReject(row.id)}
                onRestore={() => handleRestore(row.id)}
                onDelete={() => handleDelete(row.id)}
              />
            ))}
          </ul>
        </section>
      )
    })
  }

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
            <HouseholdPageTitle current="/settings/household/link-suggestions" />
          </h1>
        </div>
      </Toolbar>

      <div className="overflow-y-auto [container-type:size] space-y-3 pb-4">
        {roleKnown && readOnly && <ReadOnlyNote />}
        <div className="space-y-2 px-4 pt-3">
          <FilterGroup
            label={t('linkSuggestions.filter.state')}
            options={['waiting', 'rejected'] as const}
            value={view}
            onChange={(value) => {
              setView(value)
              setStatus('')
            }}
            labelOf={(value) => t(`linkSuggestions.filter.${value}`)}
          />
          {filterVendor && (
            <p className="text-sm">
              {t('linkSuggestions.oneVendor', {
                vendor: displayName(filterVendor),
              })}{' '}
              <Link
                to="/settings/household/link-suggestions"
                search={{}}
                className="font-medium underline underline-offset-2"
              >
                {t('linkSuggestions.allVendors')}
              </Link>
            </p>
          )}
        </div>
        <FormLockProvider lock={lock}>
          {!readOnly && view === 'waiting' && shownIds.length > 0 && (
            <div className="flex flex-wrap gap-2 px-4">
              <Button
                size="sm"
                disabled={busy}
                onClick={() => handleAdd(shownIds)}
              >
                {t('linkSuggestions.addAll')}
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
