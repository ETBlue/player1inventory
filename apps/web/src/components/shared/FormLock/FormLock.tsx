import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react'

/**
 * The lock of one form while its save runs. The rule is in the design guide,
 * *Patterns › Forms*, *While a save runs*.
 */
export interface FormLock {
  /** True from the press of Save until the save has settled. */
  locked: boolean
  /**
   * Locks the form at once, runs `save`, and unlocks when it settles.
   * - It answers the save's result, and lets a refusal through: the caller
   *   shows its error toast as before.
   * - A call while the form is locked runs nothing and answers `undefined`
   *   at once. So put the work after a good save (close the dialog, navigate)
   *   INSIDE `save`, not after `await run(...)`.
   */
  run: <T>(save: () => Promise<T>) => Promise<T | undefined>
}

const FormLockContext = createContext<boolean>(false)

/**
 * The form owns the lock. Pass it to `FormLockProvider` around the form, its
 * Save (also a portalled one) and, for a dialog, the `Dialog`.
 */
export function useFormLock(): FormLock {
  const [locked, setLocked] = useState(false)
  // The state is drawn one render later. The ref refuses a second Enter in
  // the same task.
  const lockedRef = useRef(false)
  // The element that had the focus when the save started.
  const focusedRef = useRef<HTMLElement | null>(null)

  const run = useCallback(
    async <T,>(save: () => Promise<T>): Promise<T | undefined> => {
      if (lockedRef.current) return undefined
      lockedRef.current = true
      focusedRef.current =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null
      // Set in the press handler: React draws a discrete event's update
      // before the next frame, so Save spins at once (not one task late,
      // like `mutation.isPending`).
      setLocked(true)
      try {
        return await save()
      } finally {
        lockedRef.current = false
        setLocked(false)
      }
    },
    [],
  )

  // After the unlock is drawn, the parts are enabled again. A disabled
  // button dropped the focus to the page body: give it back to the element
  // that had it when the save started.
  useEffect(() => {
    if (locked) return
    const focused = focusedRef.current
    focusedRef.current = null
    if (
      focused?.isConnected &&
      document.activeElement === document.body &&
      !(focused as HTMLButtonElement).disabled
    ) {
      focused.focus()
    }
  }, [locked])

  return { locked, run }
}

/** Gives the lock to every shared part inside (also inside a portal). */
export function FormLockProvider({
  lock,
  children,
}: {
  lock: FormLock
  children: ReactNode
}) {
  return (
    <FormLockContext.Provider value={lock.locked}>
      {children}
    </FormLockContext.Provider>
  )
}

/** True while the form around this part saves. Always false outside a provider. */
export function useFormLocked(): boolean {
  return useContext(FormLockContext)
}
