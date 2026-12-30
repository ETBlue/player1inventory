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
import { LocationWarningSection } from '@/components/location/LocationWarningList'
import {
  NoteDraftGuard,
  useUnsavedDrafts,
} from '@/components/notes/NoteDraftGuard'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { NotesButton } from '@/components/notes/NotesButton'
import { NotesPanel } from '@/components/notes/NotesPanel'
import {
  aboutBlocks,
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
import { useLocationWarnings } from './useLocationWarnings'

/** One place a page shows a note for (notes design 10.3). */
export interface NotesPlace {
  target: NoteTarget
  /** The card heading (`NoteHeading`). */
  heading: ReactNode
  /**
   * The place's description and, for a vendor, its links (notes
   * descriptions design P1 to P4, P9). The page fills it from the row it
   * already reads (`aboutOf(row, name)`); none for a "none" group. A list
   * gives several blocks for one place, in order (the Shopping cart page:
   * the vendor's, then the cart's; cart description design 6.2).
   */
  about?: NoteAboutContent | (NoteAboutContent | undefined)[] | undefined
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
  /**
   * Show the active location's warnings in the panel, after its description
   * (sub-locations plan PR W3, owner review of #763): the Pantry pages. Only
   * while the location has a warning (`useLocationWarnings().countsOf`); a
   * viewer then also sees the button, and the button shows the warning dot
   * (owner review round 3). `countsOf` and the panel's list follow the same
   * rule (`stockWarningFlags`, `warningPlaceIds`), so the dot shows exactly
   * when the warnings section lists at least one item.
   */
  warnings?: boolean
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
 * - An unsaved draft asks before it is lost (`NoteDraftGuard`, gap G4):
 *   closing the panel, a route change, closing the page, or a switch of the
 *   active location.
 */
export function useNotesPanel(
  places: NotesPlace[],
  options: NotesPanelOptions = {},
): NotesPanelParts {
  const { t } = useTranslation()
  const { activeLocationId, activeLocation } = useActiveLocation()
  const { canEditHere, isViewerHere } = useActiveLocationRights()
  const { data: notes } = useLocationNotes(activeLocationId || undefined)
  const { setNote } = useSetLocationNote()
  // The cards with an unsaved draft (by target key), and whether the person
  // asked to close the panel while one was open (gap G4)
  const drafts = useUnsavedDrafts()
  const [closing, setClosing] = useState(false)
  // The location the panel was opened at, or `null` while it is closed. A
  // change of the active location closes the panel and drops every draft in
  // it (review of PR 7): a draft typed for Home must never be saved at Cabin.
  // The person's own switch asks first while a draft is unsaved
  // (`NoteDraftGuard`'s `blockLocationSwitch`), so this close comes only
  // after Discard, or after the app moved off a lost location.
  //
  // One exception (bug #724): a panel opened while the active location is
  // still UNKNOWN (cloud, a cold load: the id is the `'local'` sentinel or a
  // stored id the list has not confirmed yet). When the list arrives and the
  // provider moves to the real id, that is not a switch by the person, and
  // nothing could have been typed (no role is known yet, so no editor). The
  // panel then follows the new id and stays open. With a draft it still
  // closes, as before.
  const [openState, setOpenState] = useState<{
    at: string
    known: boolean
  } | null>(null)
  const locationKnown = activeLocation !== undefined
  if (openState !== null) {
    if (openState.at !== activeLocationId) {
      setOpenState(
        !openState.known && drafts.keys.length === 0
          ? { at: activeLocationId, known: locationKnown }
          : null,
      )
    } else if (!openState.known && locationKnown) {
      setOpenState({ at: activeLocationId, known: true })
    }
  }
  const openAt = openState?.at ?? null
  const setOpenAt = (at: string | null) =>
    setOpenState(at === null ? null : { at, known: locationKnown })
  const open = openAt !== null && openAt === activeLocationId
  // `noteSeen` lives in localStorage, which React does not watch: bump this
  // after a write to it, so the dot is read again.
  const [, seenChanged] = useReducer((n: number) => n + 1, 0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const { countsOf } = useLocationWarnings()
  const hasWarnings =
    options.warnings === true && countsOf(activeLocationId) !== undefined

  const entries = places.map((place) => {
    const key = noteTargetKey(place.target)
    return { place, key, note: notes?.get(key) }
  })
  const shown = entries
    .map((e) => e.note)
    .filter((n): n is PlaceNote => n !== undefined)
  const isNew = shown.some((n) => isNoteUnseen(activeLocationId, n))
  const hasAbout = places.some((place) =>
    aboutBlocks(place.about).some(hasAboutContent),
  )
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
  // Closing drops every open draft: with an unsaved one, ask first
  const requestClose = () => {
    if (drafts.keys.length > 0) setClosing(true)
    else setOpenAt(null)
  }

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
      hasAbout={hasAbout || hasWarnings}
      hasWarning={hasWarnings}
      isNew={isNew && !open}
      expanded={open}
      controlsId={panelId}
      onClick={() => (open ? requestClose() : setOpenAt(activeLocationId))}
      {...(options.size ? { size: options.size } : {})}
      {...(options.placeName !== undefined
        ? { placeName: options.placeName }
        : {})}
    />
  )

  const panel =
    open && openAt !== null ? (
      <>
        <NotesPanel
          // A new location is a new panel: no card keeps an old draft
          key={openAt}
          id={panelId}
          canEdit={canEditHere}
          // The read-only line only for a KNOWN viewer, never while the roles
          // load or for a person with no role here
          showReadOnlyNote={isViewerHere}
          returnFocusRef={buttonRef}
          onClose={requestClose}
          onDirtyChange={drafts.report}
          {...(options.title !== undefined ? { title: options.title } : {})}
          {...(options.placement ? { placement: options.placement } : {})}
          {...(hasWarnings
            ? {
                warnings: (
                  <LocationWarningSection
                    locationId={openAt}
                    locationName={activeLocation?.name ?? ''}
                  />
                ),
              }
            : {})}
          entries={entries.map((e) => ({
            key: e.key,
            heading: e.place.heading,
            note: e.note,
            kind: e.place.target.kind,
            about: e.place.about,
            onSave: saveFor(openAt, e.place.target),
          }))}
        />
        {/* Asks before a draft is lost: on a route change or a page close,
          when the panel is closed (the button, Escape, the backdrop), and
          when the person switches the active location */}
        <NoteDraftGuard
          locations={
            drafts.keys.length > 0 ? [activeLocation?.name ?? openAt] : []
          }
          leaveRequested={closing}
          blockLocationSwitch
          onStay={() => setClosing(false)}
          onLeave={() => {
            setClosing(false)
            setOpenAt(null)
          }}
        />
      </>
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
