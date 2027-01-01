import { useTranslation } from 'react-i18next'
import { useAppLanguage } from '@/hooks/useDisplayName'
import {
  type NoteDeleteTarget,
  useNotesDeletedWith,
} from '@/hooks/useNotesDeletedWith'

interface NotesDeletedTooProps {
  /** The row the confirm deletes: a location, vendor, shelf or recipe. */
  target: NoteDeleteTarget
}

/**
 * " Its notes are deleted too." at the end of a delete confirm's text, when
 * the delete removes at least one note (notes design 10.6, gap G7).
 *
 * Put it INSIDE the dialog's description: the dialog mounts its content only
 * while it is open, so the count is asked only when the confirm opens. In
 * cloud the count may arrive after the dialog opened; the wrapper is a
 * polite live region, so a screen reader hears the line when it appears.
 * Delete is never blocked while the count loads.
 */
export function NotesDeletedToo({ target }: NotesDeletedTooProps) {
  const { t } = useTranslation()
  const deletedToo = useNotesDeletedWith(target)
  // A space joins two English sentences; TW Mandarin sentences take none (the
  // TW confirm showed "關聯。 它的便條…" before)
  const gap = useAppLanguage() === 'tw' ? '' : ' '
  return (
    <span aria-live="polite" data-notes-deleted-too>
      {deletedToo ? `${gap}${t('notes.deletedToo')}` : null}
    </span>
  )
}
