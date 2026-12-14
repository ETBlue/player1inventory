import { useBlocker } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'
import { useLocationSwitchBlocker } from '@/hooks/useActiveLocation'

// Stable: `useBlocker` registers its blocker again whenever this function
// changes, so an inline arrow would do it on every render
const alwaysBlock = () => true

/**
 * What the unsaved drafts are: only notes, or also another text (a vendor's
 * description at a location). It picks the words of the dialog.
 */
export type UnsavedDraftKind = 'notes' | 'changes'

export interface NoteDraftGuardProps {
  /**
   * The names of the locations with an unsaved draft, in the order
   * the page shows them. Empty: nothing to lose, so nothing is blocked.
   */
  locations: string[]
  /**
   * `notes` (default): the dialog speaks of unsaved notes. `changes`: at
   * least one draft is not a note, so it speaks of unsaved changes.
   */
  kind?: UnsavedDraftKind
  /**
   * The page asked to close something that holds the drafts (the notes
   * panel). The dialog opens; `onStay` or `onLeave` answers it. It does
   * nothing while `locations` is empty.
   */
  leaveRequested?: boolean
  /** Cancel after `leaveRequested`: keep the drafts open. */
  onStay?: () => void
  /** Discard after `leaveRequested`: close and lose the drafts. */
  onLeave?: () => void
  /**
   * Also ask before the person switches the active location (the notes
   * panel: its drafts belong to the active location, so a switch drops
   * them). Cancel keeps the location; Discard switches. A Notes tab lists
   * every location and leaves this off.
   */
  blockLocationSwitch?: boolean
}

/**
 * Asks before an unsaved note draft is lost (gap G4 of
 * `docs/global/notes/2026-12-12-notes-descriptions-everywhere-design.md`).
 * Used by the Notes tab of the vendor, recipe and shelf Settings pages, and
 * by the notes panel on Pantry, Shopping and Cooking (`useNotesPanel`).
 *
 * - While `locations` is not empty, EVERY route change is blocked (TanStack
 *   Router `useBlocker`): a tab, a link, Back (the app's and the browser's),
 *   the entity switcher. The shared `UnsavedChangesDialog` asks, with Cancel
 *   and Discard and no Save (each note has its own Save).
 * - Closing or reloading the page shows the browser's own prompt
 *   (`beforeunload`). Its text is the browser's, not ours.
 * - `leaveRequested` opens the same dialog for a close that is not a route
 *   change (the notes panel).
 * - `blockLocationSwitch` opens it for a switch of the active location
 *   (`useLocationSwitchBlocker`, checked in `ActiveLocationProvider`, so
 *   every switcher is covered).
 *
 * It must render inside a router. The texts name the location, never
 * "here".
 */
export function NoteDraftGuard({
  locations,
  kind = 'notes',
  leaveRequested = false,
  onStay,
  onLeave,
  blockLocationSwitch = false,
}: NoteDraftGuardProps) {
  const { t } = useTranslation()
  const dirty = locations.length > 0
  const blocker = useBlocker({
    shouldBlockFn: alwaysBlock,
    enableBeforeUnload: true,
    disabled: !dirty,
    withResolver: true,
  })
  const blocked = blocker.status === 'blocked'

  // A location switch the person asked for, held until Cancel or Discard
  const [pendingSwitch, setPendingSwitch] = useState<(() => void) | null>(null)
  const holdSwitch = useCallback((proceed: () => void) => {
    setPendingSwitch(() => proceed)
    return true
  }, [])
  useLocationSwitchBlocker(dirty && blockLocationSwitch ? holdSwitch : null)
  const switchAsked = pendingSwitch !== null && dirty

  const onlyNotes = kind === 'notes'
  const description =
    locations.length > 1
      ? t(onlyNotes ? 'notes.unsavedMany' : 'notes.unsavedChangesMany', {
          locations: locations.join(t('notes.unsavedJoin')),
        })
      : t(onlyNotes ? 'notes.unsavedOne' : 'notes.unsavedChangesOne', {
          location: locations[0] ?? '',
        })

  return (
    <UnsavedChangesDialog
      open={blocked || switchAsked || (leaveRequested && dirty)}
      title={t(onlyNotes ? 'notes.unsavedTitle' : 'common.unsavedTitle')}
      description={description}
      saveControl={null}
      onCancel={() => {
        if (blocked) blocker.reset()
        else if (switchAsked) setPendingSwitch(null)
        else onStay?.()
      }}
      onLeave={() => {
        if (blocked) blocker.proceed()
        else if (switchAsked) {
          setPendingSwitch(null)
          pendingSwitch()
        } else onLeave?.()
      }}
    />
  )
}

/**
 * Which notes have an unsaved draft, by key (a location id, or a target
 * key). `report` is stable, so it can go straight to `onDirtyChange`.
 */
export function useUnsavedDrafts() {
  const [keys, setKeys] = useState<string[]>([])
  const report = useCallback((key: string, dirty: boolean) => {
    setKeys((prev) => {
      const has = prev.includes(key)
      if (dirty === has) return prev
      return dirty ? [...prev, key] : prev.filter((k) => k !== key)
    })
  }, [])
  return { keys, report }
}
