import { createContext, useCallback, useContext, useState } from 'react'
import {
  type RegisterSaveControl,
  type SaveControl,
  useSaveControlState,
} from './useSaveControl'

interface TagLayoutContextValue {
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

const TagLayoutContext = createContext<TagLayoutContextValue | null>(null)

export function TagLayoutProvider({ children }: { children: React.ReactNode }) {
  const [isDirty, setIsDirty] = useState(false)
  const { saveControl, registerSaveControl } = useSaveControlState()
  const [saveSlot, setSaveSlot] = useState<HTMLElement | null>(null)

  const registerDirtyState = useCallback((dirty: boolean) => {
    setIsDirty(dirty)
  }, [])

  return (
    <TagLayoutContext.Provider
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
    </TagLayoutContext.Provider>
  )
}

export function useTagLayout() {
  const context = useContext(TagLayoutContext)
  if (!context) {
    throw new Error('useTagLayout must be used within TagLayoutProvider')
  }
  return context
}
