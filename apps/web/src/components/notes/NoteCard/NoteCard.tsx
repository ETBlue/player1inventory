import { Pencil, Plus } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { NoteAbout } from '@/components/notes/NoteAbout'
import { NoteEditor } from '@/components/notes/NoteEditor'
import { Button } from '@/components/ui/button'
import { useAppLanguage } from '@/hooks/useDisplayName'
import type { PlaceNote } from '@/hooks/useLocationNotes'
import { formatRelativeTimeWithHours } from '@/lib/formatRelativeTime'
import type { NoteAboutContent } from '@/lib/noteAbout'
import { showSaveError } from '@/lib/saveError'
import { NoteChangedError, TextTooLongError } from '@/types'

export interface NoteCardProps {
  /** "Location note", "Note for Costco here" (`NoteHeading`). */
  heading: ReactNode
  /** The stored note, or none. */
  note?: PlaceNote | undefined
  /**
   * What the household wrote about the place (its description, a vendor's
   * links), shown above the note (`NoteAbout`; notes descriptions design P1).
   */
  about?: NoteAboutContent | undefined
  /** A location participant or organizer (local mode: always). */
  canEdit: boolean
  /**
   * Write the text. `baseUpdatedAt` is the time of the note the person was
   * shown, or `null` for none (design L9). Rejects with `NoteChangedError`
   * when someone changed the note since: the card then keeps the draft and
   * shows the new note.
   */
  onSave?: (text: string, baseUpdatedAt: Date | null) => Promise<void>
}

/**
 * One note (notes design 10.2): the heading, the place's description and
 * links (`about`, since notes descriptions PR B), the text, "Ana, 3 hours
 * ago", and ✎ for a participant or organizer. With no note, a participant
 * gets "Add a note"; the panel shows no card to a viewer for a place with no
 * note and nothing in `about`.
 */
export function NoteCard({
  heading,
  note,
  about,
  canEdit,
  onSave,
}: NoteCardProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const [editing, setEditing] = useState(false)
  // The note time the editor started from (design L9). After a refusal it
  // moves to the note the card shows now, so the next Save is checked
  // against the note the person has seen.
  const [base, setBase] = useState<Date | null>(null)
  const [changed, setChanged] = useState(false)
  const [tooLong, setTooLong] = useState(false)

  const startEditing = () => {
    setBase(note?.updatedAt ?? null)
    setChanged(false)
    setTooLong(false)
    setEditing(true)
  }

  const save = async (text: string) => {
    if (!onSave) return
    const baseUpdatedAt = changed ? (note?.updatedAt ?? null) : base
    try {
      await onSave(text, baseUpdatedAt)
      setEditing(false)
      setChanged(false)
      setTooLong(false)
    } catch (err) {
      if (err instanceof NoteChangedError) {
        setChanged(true)
        setTooLong(false)
        return
      }
      if (err instanceof TextTooLongError) {
        setTooLong(true)
        return
      }
      showSaveError(err)
    }
  }

  return (
    <article aria-labelledby={headingId} className="space-y-1">
      <div className="flex items-center gap-2">
        <h3 id={headingId} className="flex-1 min-w-0 text-sm font-medium">
          {heading}
        </h3>
        {canEdit && note && !editing && (
          <Button
            type="button"
            variant="neutral-ghost"
            size="icon-sm"
            className="-my-1"
            aria-label={t('notes.edit')}
            aria-describedby={headingId}
            onClick={startEditing}
          >
            <Pencil />
          </Button>
        )}
      </div>
      <NoteAbout about={about} />
      {editing && changed && note && (
        <NoteBody
          note={note}
          className="rounded-sm bg-background-elevated px-2 py-1"
        />
      )}
      {editing ? (
        <NoteEditor
          label={note ? t('notes.edit') : t('notes.add')}
          initialText={note?.text ?? ''}
          onSave={save}
          onCancel={() => setEditing(false)}
          error={
            changed
              ? t('notes.changed')
              : tooLong
                ? t('notes.tooLong')
                : undefined
          }
        />
      ) : note ? (
        <NoteBody note={note} />
      ) : (
        canEdit && (
          <Button
            type="button"
            variant="neutral-outline"
            size="sm"
            icon={<Plus />}
            aria-describedby={headingId}
            onClick={startEditing}
          >
            {t('notes.add')}
          </Button>
        )
      )}
    </article>
  )
}

function NoteBody({
  note,
  className,
}: {
  note: PlaceNote
  className?: string
}) {
  const { t } = useTranslation()
  const language = useAppLanguage()
  const time = formatRelativeTimeWithHours(note.updatedAt, language)
  const when = <time dateTime={note.updatedAt.toISOString()} />
  return (
    <div className={className}>
      <p className="whitespace-pre-wrap break-words text-sm">{note.text}</p>
      <p className="text-xs text-foreground-muted">
        {note.updatedBy ? (
          // The author's name as stored: a person's name, no capitalize
          <Trans
            i18nKey="notes.byWhen"
            values={{
              name: note.updatedBy.deleted
                ? t('notes.deletedAccount')
                : note.updatedBy.name,
              time,
            }}
            components={{ when }}
          />
        ) : (
          <Trans i18nKey="notes.when" values={{ time }} components={{ when }} />
        )}
      </p>
    </div>
  )
}
