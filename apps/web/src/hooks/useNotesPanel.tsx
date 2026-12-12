import {
  type ReactNode,
  useEffect,
  useId,
  useReducer,
  useRef,
  useState,
} from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NotesButton } from '@/components/notes/NotesButton'
import { NotesPanel } from '@/components/notes/NotesPanel'
import {
  aboutOf,
  hasAboutContent,
  type NoteAboutContent,
} from '@/lib/noteAbout'
import { isNoteUnseen, markNotesSeen } from '@/lib/noteSeen'
import { type NoteTarget, noteTargetKey } from '@/types'
import { useActiveLocation } from './useActiveLocation'
import { useActiveLocationRights } from './useActiveLocationRights'
import {
  type PlaceNote,
  useLocationNotes,
  useSetLocationNote,
} from './useLocationNotes'

/** One place a page shows a note for (notes design 10.3). */
export interface NotesPlace {
  target: NoteTarget
  /** The card heading (`NoteHeading`). */
  heading: ReactNode
  /**
   * The place's description and, for a vendor, its links (notes
   * descriptions design P1 to P4, P9). The page fills it from the row it
   * already reads (`aboutOf(row, name)`); none for a "none" group.
   */
  about?: NoteAboutContent | undefined
}

export interface NotesPanelOptions {
  /** `sm` on a Cooking recipe card. */
  size?: 'default' | 'sm'
  /** "Notes for Curry": the place, as the page shows it. */
  placeName?: string
  /** The region's name and heading. Default "Notes". */
  title?: string
  /**
   * `overlay` (default): a panel opened from the top bar; it lies over the
   * page and does not push it down. `inline`: a panel opened from a list
   * item (a Cooking recipe card); it pushes the content below it down.
   * See `NotesPanel`.
   */
  placement?: 'overlay' | 'inline'
}

export interface NotesPanelParts {
  /** The notes button, or `null` (a viewer with nothing to read). */
  button: ReactNode
  /** The open panel, or `null` while it is closed. */
  panel: ReactNode
  open: boolean
}

/**
 * The notes of the ACTIVE location for some places, as a button and a panel
 * the page puts where it wants them (notes design L4, L5, L10, 10.3).
 *
 * - The places are listed in order: the location note first.
 * - Who: `useActiveLocationRights().canEditHere` (participant or organizer;
 *   local mode: always) writes; a viewer reads, and sees the button only when
 *   one of these places has a note, a description or a link (`hasAbout`,
 *   notes descriptions design P7).
 * - The filled icon and the dot are about NOTES only (P8, owner Q4): a
 *   description has no author and no time.
 * - The dot: a shown note this device has not shown since it changed
 *   (`lib/noteSeen.ts`). Opening the panel marks the shown notes seen, also
 *   when one changes while it is open (a live update); a save marks the saved
 *   note seen.
 * - Every page visit starts closed.
 */
export function useNotesPanel(
  places: NotesPlace[],
  options: NotesPanelOptions = {},
): NotesPanelParts {
  const { t } = useTranslation()
  const { activeLocationId } = useActiveLocation()
  const { canEditHere, isViewerHere } = useActiveLocationRights()
  const { data: notes } = useLocationNotes(activeLocationId || undefined)
  const { setNote } = useSetLocationNote()
  // The location the panel was opened at, or `null` while it is closed. A
  // change of the active location closes the panel and drops every draft in
  // it (review of PR 7): a draft typed for Home must never be saved at Cabin.
  const [openAt, setOpenAt] = useState<string | null>(null)
  if (openAt !== null && openAt !== activeLocationId) setOpenAt(null)
  const open = openAt !== null && openAt === activeLocationId
  // `noteSeen` lives in localStorage, which React does not watch: bump this
  // after a write to it, so the dot is read again.
  const [, seenChanged] = useReducer((n: number) => n + 1, 0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  const entries = places.map((place) => {
    const key = noteTargetKey(place.target)
    return { place, key, note: notes?.get(key) }
  })
  const shown = entries
    .map((e) => e.note)
    .filter((n): n is PlaceNote => n !== undefined)
  const isNew = shown.some((n) => isNoteUnseen(activeLocationId, n))
  const hasAbout = places.some((place) => hasAboutContent(place.about))
  // One string for "which note versions are shown", for the effect below
  const shownSignature = entries
    .map((e) => (e.note ? `${e.key}@${e.note.updatedAt.toISOString()}` : ''))
    .join('|')

  // biome-ignore lint/correctness/useExhaustiveDependencies: `shownSignature` stands for `shown`
  useEffect(() => {
    if (!open || shown.length === 0) return
    markNotesSeen(activeLocationId, shown)
    seenChanged()
  }, [open, activeLocationId, shownSignature])

  // `locationId` is the location the panel was opened at, fixed when the
  // card renders, never the active location at the time of the click
  const saveFor =
    (locationId: string, target: NoteTarget) =>
    async (text: string, baseUpdatedAt: Date | null) => {
      const saved = await setNote({
        locationId,
        target,
        text,
        baseUpdatedAt,
      })
      if (saved) {
        markNotesSeen(locationId, [saved])
        seenChanged()
      }
      toast.success(saved ? t('notes.saved') : t('notes.cleared'))
    }

  const button = (
    <NotesButton
      ref={buttonRef}
      canEdit={canEditHere}
      hasNote={shown.length > 0}
      hasAbout={hasAbout}
      isNew={isNew && !open}
      expanded={open}
      controlsId={panelId}
      onClick={() => setOpenAt(open ? null : activeLocationId)}
      {...(options.size ? { size: options.size } : {})}
      {...(options.placeName !== undefined
        ? { placeName: options.placeName }
        : {})}
    />
  )

  const panel =
    open && openAt !== null ? (
      <NotesPanel
        // A new location is a new panel: no card keeps an old draft
        key={openAt}
        id={panelId}
        canEdit={canEditHere}
        // The read-only line only for a KNOWN viewer, never while the roles
        // load or for a person with no role here
        showReadOnlyNote={isViewerHere}
        returnFocusRef={buttonRef}
        onClose={() => setOpenAt(null)}
        {...(options.title !== undefined ? { title: options.title } : {})}
        {...(options.placement ? { placement: options.placement } : {})}
        entries={entries.map((e) => ({
          key: e.key,
          heading: e.place.heading,
          note: e.note,
          kind: e.place.target.kind,
          about: e.place.about,
          onSave: saveFor(openAt, e.place.target),
        }))}
      />
    ) : null

  return { button, panel, open }
}

/**
 * The location place every top bar panel lists first: the heading "Note for
 * {location}" and the ACTIVE location's description (notes descriptions
 * design P2, owner Q3). The location name is shown as stored.
 */
export function useLocationNotesPlace(): NotesPlace {
  const { activeLocation } = useActiveLocation()
  return {
    target: { kind: 'location' },
    heading: <NoteHeading target={{ kind: 'location' }} />,
    about: aboutOf(activeLocation, activeLocation?.name ?? ''),
  }
}

/**
 * `useNotesPanel` for a place inside a list (a Cooking recipe card), where a
 * hook cannot be called once per row.
 */
export function NotesPlaces({
  places,
  options,
  children,
}: {
  places: NotesPlace[]
  options?: NotesPanelOptions
  children: (parts: NotesPanelParts) => ReactNode
}) {
  return <>{children(useNotesPanel(places, options))}</>
}

/**
 * The target keys of the active location that have a note, for the card
 * marks of a group list or the Shopping list (notes design 10.3). Only THIS
 * location's notes: a note of another location never marks a card here (T17).
 */
export function useNotedTargets(): (target: NoteTarget) => boolean {
  const { activeLocationId } = useActiveLocation()
  const { data: notes } = useLocationNotes(activeLocationId || undefined)
  return (target) => notes?.has(noteTargetKey(target)) ?? false
}
