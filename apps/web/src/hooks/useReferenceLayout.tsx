// The layout state of a nutrient or effect page (catalog templates plan PR
// N3): the same as `useRecipeLayout`, for `routes/settings/household/nutrients/$ref.tsx`
// and `effects/$ref.tsx`.
import { createContext, useCallback, useContext, useState } from 'react'
import {
  type RegisterSaveControl,
  type SaveControl,
  useSaveControlState,
} from './useSaveControl'

interface ReferenceLayoutContextValue {
  isDirty: boolean
  registerDirtyState: (dirty: boolean) => void
  /**
   * The Info form's save, for the unsaved-changes dialog's Save button
   * (`components/shared/UnsavedChangesDialog`). `null` while no form is
   * mounted. The form registers it with `registerSaveControl`.
   */
  saveControl: SaveControl | null
  registerSaveControl: RegisterSaveControl
  /**
   * The place in the top bar where the Info form's Save goes (design guide,
   * *Patterns › Forms*, *Save in the top bar*; issue #540). The layout
   * renders it and registers it with `setSaveSlot`; the Info tab portals its
   * Save there (`TopBarSaveButton`). `null` until the top bar has mounted.
   * The other tabs leave it empty.
   */
  saveSlot: HTMLElement | null
  setSaveSlot: (element: HTMLElement | null) => void
}

const ReferenceLayoutContext =
  createContext<ReferenceLayoutContextValue | null>(null)

export function ReferenceLayoutProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [isDirty, setIsDirty] = useState(false)
  const { saveControl, registerSaveControl } = useSaveControlState()
  const [saveSlot, setSaveSlot] = useState<HTMLElement | null>(null)

  const registerDirtyState = useCallback((dirty: boolean) => {
    setIsDirty(dirty)
  }, [])

  return (
    <ReferenceLayoutContext.Provider
      value={{
        isDirty,
        registerDirtyState,
        saveControl,
        registerSaveControl,
        saveSlot,
        setSaveSlot,
      }}
    >
      {children}
    </ReferenceLayoutContext.Provider>
  )
}

export function useReferenceLayout() {
  const context = useContext(ReferenceLayoutContext)
  if (!context) {
    throw new Error(
      'useReferenceLayout must be used within ReferenceLayoutProvider',
    )
  }
  return context
}
