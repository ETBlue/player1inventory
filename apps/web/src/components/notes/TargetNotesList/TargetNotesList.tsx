import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { Trans, useTranslation } from 'react-i18next'
import { toast } from 'sonner'
import { NoteCard } from '@/components/notes/NoteCard'
import { useUnsavedDrafts } from '@/components/notes/NoteDraftGuard'
import { NoteHeading } from '@/components/notes/NoteHeading'
import { ReadOnlyNote } from '@/components/shared/ReadOnlyNote'
import { useLocationNotes, useSetLocationNote } from '@/hooks/useLocationNotes'
import { useLocations } from '@/hooks/useLocations'
import { usePermissions } from '@/hooks/usePermissions'
import { markNotesSeen } from '@/lib/noteSeen'
import { type Location, type NoteTarget, noteTargetKey } from '@/types'

/** A vendor, shelf or recipe: a target with a row (never a "none" group). */
export interface RowNoteTarget {
  kind: Exclude<NoteTarget['kind'], 'location'>
  id: string
}

export interface TargetNotesListProps {
  target: RowNoteTarget
  /** The row's display name (`useDisplayName()`), for the headings. */
  name: string
  /**
   * The names of the locations whose note has an unsaved draft, in list
   * order (`[]` for none). The Notes tab passes them to `NoteDraftGuard`, so
   * leaving the tab asks first (gap G4).
   */
  onUnsavedChange?: (locations: string[]) => void
}

/** What one location row shows, so the list knows when nothing shows. */
type RowState = 'loading' | 'shown' | 'hidden'

/**
 * The note about one vendor, shelf or recipe at EVERY location the person
 * has a role at (notes descriptions plan PR A; design
 * `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`,
 * 4.1 and 5.1). Used by the Notes tab of the vendor, shelf and recipe
 * Settings pages.
 *
 * - One `LocationNoteRow` per location of `useLocations()` (the switcher
 *   list: only locations with a role). Each row reads its OWN location's
 *   notes, never the active location's (V1, V2).
 * - A participant or organizer there edits; a known viewer there reads, with
 *   the read-only line. A location with no note shows "Add a note" to a
 *   person who can edit there, and nothing to anyone else (V3, V5).
 * - Viewing does not mark notes seen; a save marks the saved note seen (V4,
 *   V8).
 */
export function TargetNotesList({
  target,
  name,
  onUnsavedChange,
}: TargetNotesListProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const { data: locations, isLoading } = useLocations()
  const [states, setStates] = useState<Record<string, RowState>>({})
  const report = useCallback((locationId: string, state: RowState) => {
    setStates((prev) =>
      prev[locationId] === state ? prev : { ...prev, [locationId]: state },
    )
  }, [])

  const list: Location[] = locations ?? []
  const drafts = useUnsavedDrafts()
  // One string, so the effect runs only when the set of names changes
  const unsavedNames = list
    .filter((l) => drafts.keys.includes(l.id))
    .map((l) => l.name)
  const unsavedSignature = JSON.stringify(unsavedNames)
  const onUnsavedChangeRef = useRef(onUnsavedChange)
  onUnsavedChangeRef.current = onUnsavedChange
  useEffect(() => {
    onUnsavedChangeRef.current?.(JSON.parse(unsavedSignature) as string[])
  }, [unsavedSignature])
  const noLocations = !isLoading && locations !== undefined && list.length === 0
  const nothingShown =
    list.length > 0 && list.every((l) => states[l.id] === 'hidden')

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h2 id={headingId} className="sr-only">
        {t('settings.notes.heading', { name })}
      </h2>
      {list.map((location) => (
        <LocationNoteRow
          key={location.id}
          location={location}
          target={target}
          name={name}
          onState={report}
          onDirtyChange={drafts.report}
        />
      ))}
      {nothingShown && (
        <p className="text-sm text-foreground-muted">
          <Trans
            i18nKey="settings.notes.none"
            values={{ name }}
            components={{
              name: (
                <span
                  className={
                    target.kind === 'vendor' ? undefined : 'capitalize'
                  }
                />
              ),
            }}
          />
        </p>
      )}
      {noLocations && (
        <p className="text-sm text-foreground-muted">
          {t('settings.notes.noLocations')}
        </p>
      )}
    </section>
  )
}

function LocationNoteRow({
  location,
  target,
  name,
  onState,
  onDirtyChange,
}: {
  location: Location
  target: RowNoteTarget
  name: string
  onState: (locationId: string, state: RowState) => void
  onDirtyChange: (locationId: string, dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const { canEditLocation, roleAt } = usePermissions()
  // This row's own location, never the active one (V1)
  const { data: notes, isLoading, isError } = useLocationNotes(location.id)
  const { setNote } = useSetLocationNote()
  const canEdit = canEditLocation(location.id)
  // The read-only line only for a KNOWN viewer, never while the roles load
  const showReadOnly = roleAt(location.id) === 'viewer'
  const note = notes?.get(noteTargetKey(target))

  const state: RowState = isLoading
    ? 'loading'
    : isError || note || canEdit
      ? 'shown'
      : 'hidden'
  useEffect(() => {
    onState(location.id, state)
  }, [onState, location.id, state])

  if (state !== 'shown') return null

  if (isError && !notes) {
    return (
      <p role="alert" className="text-sm text-status-error-foreground">
        {t('settings.notes.loadError', { location: location.name })}
      </p>
    )
  }

  // Bound to THIS row's location when it renders (V4)
  const onSave = async (text: string, baseUpdatedAt: Date | null) => {
    const saved = await setNote({
      locationId: location.id,
      target,
      text,
      baseUpdatedAt,
    })
    if (saved) markNotesSeen(location.id, [saved])
    toast.success(saved ? t('notes.saved') : t('notes.cleared'))
  }

  return (
    <div className="space-y-1">
      <NoteCard
        heading={
          <NoteHeading target={target} name={name} location={location.name} />
        }
        note={note}
        canEdit={canEdit}
        onSave={onSave}
        onDirtyChange={(dirty) => onDirtyChange(location.id, dirty)}
      />
      {showReadOnly && note && (
        <ReadOnlyNote text={t('notes.readOnly')} className="px-0 py-0" />
      )}
    </div>
  )
}
