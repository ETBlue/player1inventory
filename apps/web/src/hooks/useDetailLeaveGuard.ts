import { useNavigate, useRouter } from '@tanstack/react-router'
import type { MouseEvent } from 'react'
import { useState } from 'react'

type PendingLeave =
  | { kind: 'back' }
  | { kind: 'go'; to: string; replace: boolean }

/**
 * The leave guard of the Settings tag, vendor, recipe and shelf pages: a tab
 * click, Back, and a pick in the title's entity switcher all ask first when
 * the Info form has unsaved changes. The page shows `UnsavedChangesDialog`
 * with `dialogOpen`, `cancel` and `confirm` (its Save runs the form's own save
 * and then calls `confirm`).
 *
 * `switchTo(path)` navigates with `replace: true`, also after the dialog
 * (design `docs/global/navigation/2026-12-05-entity-switcher-design.md`): a
 * switch replaces the history entry, so Back still goes to the list.
 */
export function useDetailLeaveGuard({
  isDirty,
  goBack,
}: {
  isDirty: boolean
  goBack: () => void
}) {
  const navigate = useNavigate()
  const router = useRouter()
  const [pending, setPending] = useState<PendingLeave | null>(null)

  /** A tab link's `onClick`: with unsaved changes, stop the click and ask. */
  const onTabClick = (e: MouseEvent<HTMLAnchorElement>, path: string) => {
    if (isDirty && router.state.location.pathname !== path) {
      e.preventDefault()
      setPending({ kind: 'go', to: path, replace: false })
    }
  }

  const back = () => {
    if (isDirty) setPending({ kind: 'back' })
    else goBack()
  }

  /** Open another entity's page, replacing this history entry. */
  const switchTo = (path: string) => {
    if (isDirty) setPending({ kind: 'go', to: path, replace: true })
    else navigate({ to: path, replace: true })
  }

  const confirm = () => {
    const leave = pending
    setPending(null)
    if (!leave) return
    if (leave.kind === 'back') goBack()
    else navigate({ to: leave.to, replace: leave.replace })
  }

  const cancel = () => setPending(null)

  return {
    dialogOpen: pending !== null,
    onTabClick,
    back,
    switchTo,
    confirm,
    cancel,
  }
}
