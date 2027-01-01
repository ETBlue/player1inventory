import { Link } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { Badge, type BadgeProps } from '@/components/ui/badge'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useLocations } from '@/hooks/useLocations'
import {
  useLocationWarningItems,
  type WarningKind,
  type WarningListEntry,
} from '@/hooks/useLocationWarningItems'
import { orderWarningEntries, WARNING_KINDS } from '@/lib/locationWarnings'

export interface LocationWarningListProps {
  /** The location the list is about (its name is in the heading). */
  locationId: string
  locationName: string
  /** The warnings that are on (they show in the count line, 0 too). */
  kinds: WarningKind[]
  /** One entry per stock row with at least one warning, in any order. */
  entries: WarningListEntry[]
  isLoading?: boolean
  /** The name of a sub-location, for an item that is in one. */
  placeNameOf: (locationId: string) => string
}

const MARK_KEY: Record<WarningKind, string> = {
  expiring: 'locationWarnings.mark.expiring',
  notChecked: 'locationWarnings.mark.notChecked',
  low: 'locationWarnings.mark.low',
}

/** The colour of each mark (owner review of #773, round 2): expiring in
 * the error colour, not checked neutral, low stock in the warning colour.
 * The rule: design guide *Patterns › Notes*, *The warning panel*. */
const MARK_VARIANT: Record<WarningKind, BadgeProps['variant']> = {
  expiring: 'error-inverse',
  notChecked: 'neutral-outline',
  low: 'warning-inverse',
}

const COUNT_KEY: Record<WarningKind, string> = {
  expiring: 'locationWarnings.expiring',
  notChecked: 'locationWarnings.notChecked',
  low: 'locationWarnings.low',
}

/**
 * The content of a warning panel: a heading that names the location, a count
 * line, then ONE list of the items that need attention. Each item shows once,
 * with a mark for each of its warnings. The look, the order and the counts:
 * design guide *Patterns › Notes*, *The warning panel*. Used in the notes
 * panel of the Pantry pages and in the warning panel of the location page.
 */
export function LocationWarningList({
  locationId,
  locationName,
  kinds,
  entries,
  isLoading = false,
  placeNameOf,
}: LocationWarningListProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const headingId = useId()
  // Only the warnings that are on give a mark; a row with no mark left is
  // not listed
  const shown = entries
    .map((entry) => ({
      ...entry,
      kinds: WARNING_KINDS.filter(
        (kind) => kinds.includes(kind) && entry.kinds.includes(kind),
      ),
    }))
    .filter((entry) => entry.kinds.length > 0)
  const ordered = orderWarningEntries(shown, (entry) => displayName(entry.item))
  const counts = kinds.map((kind) =>
    t(COUNT_KEY[kind], {
      n: ordered.filter((entry) => entry.kinds.includes(kind)).length,
    }),
  )
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-2"
      data-location-warnings
    >
      <h3
        id={headingId}
        className="flex items-center gap-1 text-sm font-medium"
      >
        <TriangleAlert
          aria-hidden="true"
          className="h-4 w-4 shrink-0 text-status-warning-foreground"
        />
        <span className="normal-case">
          {t('locationWarnings.panel.heading', { name: locationName })}
        </span>
      </h3>
      {isLoading ? (
        <p className="text-sm text-foreground-muted">{t('common.loading')}</p>
      ) : ordered.length === 0 ? (
        <p className="text-sm">
          {t('locationWarnings.panel.none', { name: locationName })}
        </p>
      ) : (
        <>
          <p className="text-sm text-foreground-muted">
            {t('locationWarnings.panel.count', {
              count: ordered.length,
              parts: counts.join(t('locationWarnings.separator')),
            })}
          </p>
          <ul className="space-y-1.5">
            {ordered.map((entry) => (
              <li
                key={`${entry.locationId}:${entry.itemId}`}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm"
              >
                <span>
                  <Link
                    to="/items/$id"
                    params={{ id: entry.itemId }}
                    className="capitalize underline underline-offset-2"
                  >
                    {displayName(entry.item)}
                  </Link>
                  {entry.locationId !== locationId && (
                    <span className="text-foreground-muted">
                      {' '}
                      {t('locationWarnings.panel.inPlace', {
                        name: placeNameOf(entry.locationId),
                      })}
                    </span>
                  )}
                </span>
                <span className="flex flex-wrap gap-1">
                  {entry.kinds.map((kind) => (
                    <Badge
                      key={kind}
                      variant={MARK_VARIANT[kind]}
                      className="normal-case"
                      data-warning-kind={kind}
                    >
                      {t(MARK_KEY[kind])}
                    </Badge>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

/**
 * `LocationWarningList` with its data (`useLocationWarningItems`), for an
 * OPEN panel: it reads only while it is mounted. The notes panel of the
 * Pantry pages and the location page's warning panel render it.
 */
export function LocationWarningSection({
  locationId,
  locationName,
}: {
  locationId: string
  locationName: string
}) {
  const { kinds, entries, isLoading } = useLocationWarningItems(
    locationId,
    true,
  )
  const { data: rows = [] } = useLocations()
  return (
    <LocationWarningList
      locationId={locationId}
      locationName={locationName}
      kinds={kinds}
      entries={entries}
      isLoading={isLoading}
      placeNameOf={(id) => rows.find((row) => row.id === id)?.name ?? id}
    />
  )
}
