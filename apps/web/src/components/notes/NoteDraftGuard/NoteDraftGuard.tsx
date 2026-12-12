import { useBlocker } from '@tanstack/react-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { UnsavedChangesDialog } from '@/components/shared/UnsavedChangesDialog'

// Stable: `useBlocker` registers its blocker again whenever this function
// changes, so an inline arrow would do it on every render
const alwaysBlock = () => true

export interface NoteDraftGuardProps {
  /**
   * The names of the locations whose note has an unsaved draft, in the order
   * the page shows them. Empty: nothing to lose, so nothing is blocked.
   */
  locations: string[]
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
 *
 * It must render inside a router. The texts name the location, never
 * "here".
 */
export function NoteDraftGuard({
  locations,
  leaveRequested = false,
  onStay,
  onLeave,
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

  const description =
    locations.length > 1
      ? t('notes.unsavedMany', {
          locations: locations.join(t('notes.unsavedJoin')),
        })
      : t('notes.unsavedOne', { location: locations[0] ?? '' })

  return (
    <UnsavedChangesDialog
      open={blocked || (leaveRequested && dirty)}
      title={t('notes.unsavedTitle')}
      description={description}
      saveControl={null}
      onCancel={() => {
        if (blocked) blocker.reset()
        else onStay?.()
      }}
      onLeave={() => {
        if (blocked) blocker.proceed()
        else onLeave?.()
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
