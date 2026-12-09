import { Trans } from 'react-i18next'
import { useActiveLocation } from '@/hooks/useActiveLocation'
import type { NoteTarget } from '@/types'

interface NoteHeadingProps {
  target: NoteTarget
  /**
   * The vendor, shelf or recipe name, as the page shows it
   * (`useDisplayName()`). Not used for the location note and the "none"
   * groups.
   */
  name?: string
  /**
   * The location the note is at. Default: the ACTIVE location's name (every
   * note a page shows is at the active location). Stories and tests with no
   * `ActiveLocationProvider` pass it.
   */
  location?: string
}

const NAMED_KEY = {
  vendor: 'vendor',
  shelf: 'shelf',
  recipe: 'recipe',
} as const

const NONE_KEY = {
  vendor: 'noVendor',
  shelf: 'noShelf',
  recipe: 'noRecipe',
} as const

/**
 * The heading text of one note (notes design 10.2): "Note for Home",
 * "Note for Costco at Home", or the text of a "none" group at Home.
 *
 * **Never "here": the heading names the location** (follow-ups after #570,
 * owner 2026-12-09; design guide *Voice & Tone › Copy Guidelines*). The
 * location name is shown as stored, with no `capitalize` (root `CLAUDE.md`,
 * *Name Display Convention*). Only while the active location is not known
 * yet (no name to show), the heading leaves the location out
 * (`notes.unnamed.*`).
 *
 * A shelf or recipe name is capitalized, a vendor name is shown as stored.
 * So each name is a part of the translated sentence, not plain text inside
 * it (`i18n/CLAUDE.md`, *Entity names stay out of the translated string*):
 * TW puts them in another order.
 */
export function NoteHeading({ target, name, location }: NoteHeadingProps) {
  const { activeLocation } = useActiveLocation()
  const locationName = location ?? activeLocation?.name
  const prefix =
    locationName === undefined || locationName === ''
      ? 'notes.unnamed.'
      : 'notes.'
  const components = {
    // As stored: no capitalize on a location name
    location: <span data-note-location="" />,
    name: (
      <span
        className={
          target.kind === 'vendor' || target.kind === 'location'
            ? undefined
            : 'capitalize'
        }
      />
    ),
  }
  if (target.kind === 'location')
    return (
      <Trans
        i18nKey={`${prefix}location`}
        values={{ location: locationName }}
        components={components}
      />
    )
  if (target.id === null || name === undefined)
    return (
      <Trans
        i18nKey={`${prefix}${NONE_KEY[target.kind]}`}
        values={{ location: locationName }}
        components={components}
      />
    )
  return (
    <Trans
      i18nKey={`${prefix}${NAMED_KEY[target.kind]}`}
      values={{ [target.kind]: name, location: locationName }}
      components={components}
    />
  )
}
