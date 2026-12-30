import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { NoteAbout } from '@/components/notes/NoteAbout'
import { NoteCard } from '@/components/notes/NoteCard'
import { NotesSeparator } from '@/components/notes/NotesSeparator'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import type { PlaceNote } from '@/hooks/useLocationNotes'
import { inertAfter } from '@/lib/inertAfter'
import {
  aboutBlocks,
  hasAboutContent,
  type NoteAboutContent,
} from '@/lib/noteAbout'
import { isComposingKey } from '@/lib/submitShortcut'
import { cn } from '@/lib/utils'
import type { NoteTarget } from '@/types'

export interface NotesPanelEntry {
  /** The target key (`noteTargetKey`); unique in the panel. */
  key: string
  heading: ReactNode
  note?: PlaceNote | undefined
  /**
   * The kind of place (`location`, `vendor`, `shelf`, `recipe`). Only the
   * description heading reads it: a shelf or recipe name is capitalized.
   */
  kind?: NoteTarget['kind']
  /**
   * The place's description and links (`NoteAbout`), as one block or a
   * list of blocks (a cart page: the vendor's, then the cart's). Listed
   * AFTER every note of the panel, under one separator (owner order,
   * 2026-12-12).
   */
  about?: NoteAboutContent | (NoteAboutContent | undefined)[] | undefined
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
  /** The region's name. Default "Notes". */
  title?: string
  /**
   * Where the panel sits (follow-ups after #570, owner 2026-12-09):
   * - `overlay` (default): opened from the TOP BAR. It lies over the page,
   *   right under the top bar, full width, and does not push the page down.
   *   The page under it is dimmed and inert; a click on the dimmed part
   *   closes the panel. The panel is as tall as its notes, and scrolls on
   *   its own only when it would pass the bottom of `<main>`.
   * - `inline`: opened from a list item (a Cooking recipe card). It is in
   *   the list, so it pushes the content below it down.
   */
  placement?: 'overlay' | 'inline'
  /**
   * A card's editor draft started or stopped being unsaved (by entry key).
   * `useNotesPanel` uses it to ask before the panel closes (gap G4).
   */
  onDirtyChange?: (key: string, dirty: boolean) => void
  /**
   * The location's warnings (`LocationWarningList`; sub-locations plan PR
   * W3, owner review of #763): shown right after the location's description
   * block (the `location` entry's), before the vendor's, shelf's or recipe's.
   * The location page's warning panel passes only this, with no entries.
   */
  warnings?: ReactNode
  className?: string
}

/**
 * The open notes of one page (notes design L10, 10.2 and 10.7): a region
 * named "Notes" (or `title`) with one `NoteCard` per place. It has no
 * heading row and no close button: the notes button toggles it, and Escape
 * closes it. Focus goes to the panel when it opens, and back to the button
 * when Escape or a click on the dimmed page closes it.
 *
 * **The order** (owner, 2026-12-12; notes descriptions design 4.4):
 *
 * 1. the notes, in the order of `entries` (the location note, then the
 *    vendor, shelf or recipe note; the cart note is the vendor note);
 * 2. for a viewer, the read-only line, when a note shows;
 * 3. ONE full-width separator, only when notes AND descriptions show;
 * 4. the descriptions, in the same order (`NoteAbout`: the location's, then
 *    the vendor's with its links, or the shelf's or recipe's).
 *
 * A participant always sees a card per place (Add a note), so the notes
 * part is never empty for them. A viewer sees only the places with a note;
 * with no note at all they see only the descriptions, with no separator
 * above them (nothing to separate them from).
 */
export function NotesPanel({
  id,
  entries,
  canEdit,
  showReadOnlyNote = false,
  onClose,
  returnFocusRef,
  title,
  placement = 'overlay',
  onDirtyChange,
  warnings,
  className,
}: NotesPanelProps) {
  const { t } = useTranslation()
  const sectionRef = useRef<HTMLElement>(null)
  const anchorRef = useRef<HTMLDivElement>(null)
  // The room from the top of the panel to the bottom of `<main>`, in px.
  // `undefined` until measured (jsdom measures 0, so it stays undefined).
  const [room, setRoom] = useState<number | undefined>(undefined)
  // The note cards: every place for a participant, the noted ones for a
  // viewer
  const shownNotes = canEdit ? entries : entries.filter((e) => e.note)
  // The description blocks, after the notes (owner order, 2026-12-12)
  // (one place may have several blocks, so each block has its own key)
  const shownAbouts = entries.flatMap((e) =>
    aboutBlocks(e.about)
      .filter(hasAboutContent)
      .map((about, index) => ({
        key: `${e.key}#${index}`,
        about,
        kind: e.kind,
      })),
  )
  // "You can read this note, but not change it." only when a note shows: a
  // description alone is not a note, and nobody at a location can change it
  const showsNote = shownNotes.some((e) => e.note)
  const overlay = placement === 'overlay'

  useEffect(() => {
    // `preventScroll`: this runs before the panel's height limit is set, and
    // a plain focus() of a tall panel scrolled <main>, so the top bar (and
    // the button that closes the panel) went out of view
    sectionRef.current?.focus({ preventScroll: true })
  }, [])

  // The overlay: the page after it is inert, and the panel is at most as
  // tall as the room left in `<main>`
  useLayoutEffect(() => {
    const anchor = anchorRef.current
    if (!overlay || !anchor) return
    const boundary = anchor.closest('main')
    const restore = inertAfter(anchor, boundary)
    const measure = () => {
      const bottom = boundary
        ? boundary.getBoundingClientRect().bottom
        : window.innerHeight
      const space = Math.floor(bottom - anchor.getBoundingClientRect().top)
      setRoom(space > 0 ? space : undefined)
    }
    measure()
    window.addEventListener('resize', measure)
    return () => {
      window.removeEventListener('resize', measure)
      restore()
    }
  }, [overlay])

  const close = () => {
    onClose()
    returnFocusRef?.current?.focus()
  }

  const section = (
    // biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape anywhere in the panel closes it (the keys come from the buttons and fields inside)
    <section
      ref={sectionRef}
      id={id}
      aria-label={title ?? t('notes.heading')}
      // Focus goes here when it opens; it is not in the Tab order
      tabIndex={-1}
      data-notes-placement={placement}
      className={cn(
        'bg-background-surface px-4 py-3 space-y-3 outline-none',
        overlay &&
          'absolute inset-x-0 top-0 z-30 overflow-y-auto overscroll-contain shadow-lg',
        className,
      )}
      style={overlay && room !== undefined ? { maxHeight: room } : undefined}
      onKeyDown={(e) => {
        // The IME's Escape only cancels its composition (`isComposingKey`)
        if (e.key === 'Escape' && !e.defaultPrevented && !isComposingKey(e)) {
          e.preventDefault()
          close()
        }
      }}
    >
      {shownNotes.map((entry) => (
        <NoteCard
          key={entry.key}
          heading={entry.heading}
          note={entry.note}
          canEdit={canEdit}
          {...(entry.onSave ? { onSave: entry.onSave } : {})}
          {...(onDirtyChange
            ? {
                onDirtyChange: (dirty: boolean) =>
                  onDirtyChange(entry.key, dirty),
              }
            : {})}
        />
      ))}
      {showReadOnlyNote && showsNote && (
        <ReadOnlyNote text={t('notes.readOnly')} className="px-0 py-0" />
      )}
      {shownNotes.length > 0 && (shownAbouts.length > 0 || warnings) && (
        <NotesSeparator />
      )}
      {shownAbouts
        .filter((entry) => entry.kind === 'location')
        .map((entry) => (
          <NoteAbout
            key={`about:${entry.key}`}
            about={entry.about}
            kind="location"
          />
        ))}
      {warnings}
      {shownAbouts
        .filter((entry) => entry.kind !== 'location')
        .map((entry) => (
          <NoteAbout
            key={`about:${entry.key}`}
            about={entry.about}
            kind={entry.kind ?? 'location'}
          />
        ))}
    </section>
  )

  if (!overlay) return section

  return (
    // A zero-height anchor in the flow, so nothing under it moves
    <div ref={anchorRef} className="relative z-30 h-0">
      {/* The dimmed page under the panel. A click on it closes the panel.
          Keyboard users have Escape and the notes button, so it is not a
          button and not in the Tab order. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a pointer-only backdrop, like a dialog overlay */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape and the notes button close the panel from the keyboard */}
      <div
        aria-hidden="true"
        data-testid="notes-backdrop"
        className="absolute inset-x-0 top-0 bg-overlay"
        style={{ height: room ?? '100cqh' }}
        onClick={close}
      />
      {section}
    </div>
  )
}
