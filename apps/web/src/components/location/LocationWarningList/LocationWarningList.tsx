import { Link } from '@tanstack/react-router'
import { TriangleAlert } from 'lucide-react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { useDisplayName } from '@/hooks/useDisplayName'
import { useLocations } from '@/hooks/useLocations'
import {
  useLocationWarningItems,
  type WarningKind,
  type WarningSection,
} from '@/hooks/useLocationWarningItems'

export interface LocationWarningListProps {
  /** The location the list is about (its name is in the heading). */
  locationId: string
  locationName: string
  sections: WarningSection[]
  isLoading?: boolean
  /** The name of a sub-location, for an item that is in one. */
  placeNameOf: (locationId: string) => string
}

const LABEL_KEY: Record<WarningKind, string> = {
  expiring: 'settings.locations.warnings.expiring',
  notChecked: 'settings.locations.warnings.notChecked',
  low: 'settings.locations.warnings.low',
}

/**
 * The content of a warning panel (sub-locations plan PR W3, owner review of
 * #763; design guide *Patterns › Warning panel*): a heading that names the
 * location, then one section per warning that is on, each listing its items
 * as links to their item pages. An item in a sub-location names that
 * location. Used in the notes panel of the Pantry pages and in the warning
 * panel of the location page.
 */
export function LocationWarningList({
  locationId,
  locationName,
  sections,
  isLoading = false,
  placeNameOf,
}: LocationWarningListProps) {
  const { t } = useTranslation()
  const displayName = useDisplayName()
  const headingId = useId()
  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3"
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
      ) : (
        sections.map((section) => (
          <div key={section.kind} className="space-y-1">
            <h4 className="text-sm text-foreground-muted">
              {t('locationWarnings.panel.section', {
                label: t(LABEL_KEY[section.kind]),
                count: section.entries.length,
              })}
            </h4>
            {section.entries.length === 0 ? (
              <p className="text-sm">
                {t('locationWarnings.panel.none', { name: locationName })}
              </p>
            ) : (
              <ul className="space-y-1">
                {section.entries.map((entry) => (
                  <li
                    key={`${entry.locationId}:${entry.itemId}`}
                    className="text-sm"
                  >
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
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))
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
  const { sections, isLoading } = useLocationWarningItems(locationId, true)
  const { data: rows = [] } = useLocations()
  return (
    <LocationWarningList
      locationId={locationId}
      locationName={locationName}
      sections={sections}
      isLoading={isLoading}
      placeNameOf={(id) => rows.find((row) => row.id === id)?.name ?? id}
    />
  )
}
