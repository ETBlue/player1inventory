import { StickyNote } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { cn } from '@/lib/utils'

interface NoteMarkProps {
  /**
   * Give it an id when the card's button is named or described by ids
   * (`GroupCard`): the button then names this mark in `aria-describedby`,
   * so a screen reader says "Has a note".
   */
  id?: string
  className?: string
}

/**
 * The small note icon on a group card or a cart card that has a note at THIS
 * location (notes design 10.2 and 10.7). The icon is hidden from screen
 * readers; a visually hidden "Has a note" says it instead. The icon is the
 * outline note, the same graphic as the `NotesButton` (owner review of #763
 * round 7, 2026-12-30; it was filled before). A card with no note shows no
 * mark at all, so the outline alone says "has a note".
 */
export function NoteMark({ id, className }: NoteMarkProps) {
  const { t } = useTranslation()
  return (
    <span
      id={id}
      data-note-mark
      className={cn(
        'inline-flex shrink-0 items-center text-foreground-muted',
        className,
      )}
    >
      <StickyNote aria-hidden="true" className="h-3.5 w-3.5" />
      <span className="sr-only">{t('notes.hasNote')}</span>
    </span>
  )
}
