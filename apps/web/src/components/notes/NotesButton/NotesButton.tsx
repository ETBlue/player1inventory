import { StickyNote } from 'lucide-react'
import type { Ref } from 'react'
import { useTranslation } from 'react-i18next'
import { WarningDot } from '@/components/shared/WarningDot'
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
  /**
   * The panel's warnings section lists at least one item (sub-locations PR
   * W3, owner review of #763 round 3). Shows the warning dot and adds
   * "needs attention" to the name.
   */
  hasWarning?: boolean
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
 * empty ("Notes, empty"): only a note inverts the button (owner, Q4; the icon itself no longer changes since round 6). The dot says a shown note is new on this device; the
 * label says it too ("Notes, new"), and the dot itself is hidden from screen
 * readers.
 *
 * Empty and "has a note": with no note in the panel the name adds "empty"
 * ("Notes, empty"). Until round 6 of the #763 review a note also filled the
 * icon; now the button's inverted fill shows it (below). The "new" dot is a
 * separate mark on the corner.
 *
 * Warning (owner review of #763 round 3, 2026-12-30): with `hasWarning` the
 * warning dot (`WarningDot`) shows on the top-right corner and the name ends
 * in "needs attention" ("Notes, new, needs attention"). Both dots are 10 px
 * and centred ON the corner (round 4), half outside the button. A new note
 * AND a warning share ONE split dot (round 5): left half "new", right half
 * warning.
 *
 * The button (round 5): an outline button (`neutral-outline`), inverted
 * (`neutral`, like the view toggle's "on" side) ONLY when a note shows. A
 * warning alone does not invert it. The icon is the same outline in both
 * states (round 6), drawn in the button's text colour: the inverted fill
 * says "has a note", as on the view toggle's "on" side, and the name says
 * "empty" when no note shows.
 */
export function NotesButton({
  canEdit,
  hasNote,
  hasAbout = false,
  hasWarning = false,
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
  const baseLabel =
    placeName !== undefined
      ? t(`notes.buttonFor${state}`, { name: placeName })
      : t(`notes.button${state}`)
  const label = hasWarning
    ? `${baseLabel}${t('locationWarnings.attention')}`
    : baseLabel
  return (
    <Button
      ref={ref}
      type="button"
      // Outline; inverted (filled) only when a note shows (owner review of
      // #763 round 5). A warning alone shows only the dot
      variant={hasNote ? 'neutral' : 'neutral-outline'}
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
      <StickyNote />
      {isNew && !hasWarning && (
        <span
          aria-hidden="true"
          data-testid="notes-new-dot"
          className="pointer-events-none absolute top-0 right-0 size-2.5 translate-x-1/2 -translate-y-1/2 rounded-full bg-importance-primary-background ring-2 ring-background-surface"
        />
      )}
      {hasWarning && <WarningDot withNew={isNew} />}
    </Button>
  )
}
