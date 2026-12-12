import { StickyNote } from 'lucide-react'
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export interface NotesButtonProps {
  /** A location participant or organizer (local mode: always). */
  canEdit: boolean
  /** A note shows in the panel this button opens. */
  hasNote: boolean
  /**
   * A description or a link shows in the panel (notes descriptions design
   * P7). It only makes the button show for a viewer: the icon, its name and
   * the dot still follow `hasNote` (P8).
   */
  hasAbout?: boolean
  /** A shown note changed since this device last opened it (`lib/noteSeen.ts`). */
  isNew: boolean
  expanded: boolean
  /** The id of the panel. Named in `aria-controls` only while it is open. */
  controlsId: string
  onClick: () => void
  /** `sm` on a Cooking recipe card. */
  size?: 'default' | 'sm'
  /**
   * The place the notes are for, already shown as the page shows it (a recipe
   * name through `useDisplayName`). The name becomes "Notes for Curry".
   */
  placeName?: string
  ref?: Ref<HTMLButtonElement>
  className?: string
}

/**
 * The notes icon button (notes design L10, 10.2 and 10.7).
 *
 * Who sees it: a location participant or organizer always, so they can add
 * the first note; a viewer only when a note, a description or a link shows in
 * the panel (`hasAbout`, since notes descriptions PR B). So it renders nothing
 * for a viewer with nothing to read. A description alone keeps the icon
 * empty ("Notes, empty"): the filled icon means a note (owner, Q4). The dot says a shown note is new on this device; the
 * label says it too ("Notes, new"), and the dot itself is hidden from screen
 * readers.
 *
 * Empty and filled (owner request 2026-12-10): with no note in the panel the
 * icon is an outline and the name adds "empty" ("Notes, empty"); with a note
 * the icon is filled. The difference is the shape, not a colour, and the
 * name says it too. The "new" dot is a separate mark on the corner.
 */
export function NotesButton({
  canEdit,
  hasNote,
  hasAbout = false,
  isNew,
  expanded,
  controlsId,
  onClick,
  size = 'default',
  placeName,
  ref,
  className,
}: NotesButtonProps) {
  const { t } = useTranslation()
  if (!canEdit && !hasNote && !hasAbout) return null
  // `isNew` needs a shown note, so "empty" and "new" never meet
  const state = !hasNote ? 'Empty' : isNew ? 'New' : ''
  const label =
    placeName !== undefined
      ? t(`notes.buttonFor${state}`, { name: placeName })
      : t(`notes.button${state}`)
  return (
    <Button
      ref={ref}
      type="button"
      variant="neutral-ghost"
      size={size === 'sm' ? 'icon-sm' : 'icon'}
      // Only a vertical negative margin on a card: a horizontal one would
      // overlap the expand button next to it (axe target-size)
      className={cn('relative shrink-0', size === 'sm' && '-my-2', className)}
      aria-label={label}
      aria-expanded={expanded}
      aria-controls={expanded ? controlsId : undefined}
      data-notes-new={isNew ? 'true' : undefined}
      data-note-state={hasNote ? 'filled' : 'empty'}
      onClick={onClick}
    >
      <StickyNote className={cn(hasNote && 'fill-current')} />
      {isNew && (
        <span
          aria-hidden="true"
          data-testid="notes-new-dot"
          className="absolute top-1 right-1 size-2 rounded-full bg-importance-primary-background ring-2 ring-background-surface"
        />
      )}
    </Button>
  )
}
