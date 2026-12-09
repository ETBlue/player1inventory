import { Trans, useTranslation } from 'react-i18next'
import type { NoteTarget } from '@/types'

interface NoteHeadingProps {
  target: NoteTarget
  /**
   * The vendor, shelf or recipe name, as the page shows it
   * (`useDisplayName()`). Not used for the location note and the "none"
   * groups.
   */
  name?: string
}

const NAMED_KEY = {
  vendor: 'notes.vendor',
  shelf: 'notes.shelf',
  recipe: 'notes.recipe',
} as const

const NONE_KEY = {
  vendor: 'notes.noVendor',
  shelf: 'notes.noShelf',
  recipe: 'notes.noRecipe',
} as const

/**
 * The heading text of one note (notes design 10.2): "Location note",
 * "Note for Costco here", or the text of a "none" group.
 *
 * The name keeps its own casing rule (root `CLAUDE.md`, *Name Display
 * Convention*): a shelf or recipe name is capitalized, a vendor name is shown
 * as stored. So the name is a `<name>` part of the translated sentence, not
 * plain text inside it (`i18n/CLAUDE.md`, *Entity names stay out of the
 * translated string*): TW puts the name in the middle.
 */
export function NoteHeading({ target, name }: NoteHeadingProps) {
  const { t } = useTranslation()
  if (target.kind === 'location') return <>{t('notes.location')}</>
  if (target.id === null || name === undefined)
    return <>{t(NONE_KEY[target.kind])}</>
  const values =
    target.kind === 'vendor'
      ? { vendor: name }
      : target.kind === 'shelf'
        ? { shelf: name }
        : { recipe: name }
  return (
    <Trans
      i18nKey={NAMED_KEY[target.kind]}
      values={values}
      components={{
        name: (
          <span
            className={target.kind === 'vendor' ? undefined : 'capitalize'}
          />
        ),
      }}
    />
  )
}
