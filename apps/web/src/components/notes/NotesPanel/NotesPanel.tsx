import { X } from 'lucide-react'
import { type ReactNode, type RefObject, useEffect, useId, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { NoteCard } from '@/components/notes/NoteCard'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { Button } from '@/components/ui/button'
import type { PlaceNote } from '@/hooks/useLocationNotes'
import { cn } from '@/lib/utils'

export interface NotesPanelEntry {
  /** The target key (`noteTargetKey`); unique in the panel. */
  key: string
  heading: ReactNode
  note?: PlaceNote | undefined
  onSave?: (text: string, baseUpdatedAt: Date | null) => Promise<void>
}

export interface NotesPanelProps {
  id: string
  /** The location note first, then the narrower note (design L5). */
  entries: NotesPanelEntry[]
  canEdit: boolean
  /**
   * Show "You can read this note, but not change it." Only for a KNOWN
   * location viewer (`useActiveLocationRights().isViewerHere`): not while
   * the roles load, and not for a person with no role here.
   */
  showReadOnlyNote?: boolean
  onClose: () => void
  /** Focus goes back here when the panel closes (the notes button). */
  returnFocusRef?: RefObject<HTMLElement | null>
  /** The region's name and heading. Default "Notes". */
  title?: string
  className?: string
}

/**
 * The open notes of one page (notes design L10, 10.2 and 10.7): a region
 * named "Notes" with its heading, ✕, and one `NoteCard` per place. Focus
 * goes to the heading when it opens, and back to the button when it closes
 * (✕ or Escape).
 *
 * A viewer sees only the places that have a note, and one line that says
 * they cannot change them. The panel scrolls on its own above 40% of the
 * page height, so the list under it stays on screen.
 */
export function NotesPanel({
  id,
  entries,
  canEdit,
  showReadOnlyNote = false,
  onClose,
  returnFocusRef,
  title,
  className,
}: NotesPanelProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const headingRef = useRef<HTMLHeadingElement>(null)
  const shown = canEdit ? entries : entries.filter((e) => e.note)

  useEffect(() => {
    headingRef.current?.focus()
  }, [])

  const close = () => {
    onClose()
    returnFocusRef?.current?.focus()
  }

  return (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape anywhere in the panel closes it (the keys come from the buttons and fields inside)
    <section
      id={id}
      aria-labelledby={headingId}
      className={cn(
        'max-h-[40cqh] overflow-y-auto bg-background-surface px-4 py-2 space-y-3',
        className,
      )}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault()
          close()
        }
      }}
    >
      <div className="flex items-center gap-2">
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className="flex-1 text-sm font-medium text-foreground-muted outline-none"
        >
          {title ?? t('notes.heading')}
        </h2>
        <Button
          type="button"
          variant="neutral-ghost"
          size="icon-sm"
          className="-my-1"
          aria-label={t('notes.close')}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      {shown.map((entry) => (
        <NoteCard
          key={entry.key}
          heading={entry.heading}
          note={entry.note}
          canEdit={canEdit}
          {...(entry.onSave ? { onSave: entry.onSave } : {})}
        />
      ))}
      {showReadOnlyNote && (
        <ReadOnlyNote text={t('notes.readOnly')} className="px-0 py-0" />
      )}
    </section>
  )
}
