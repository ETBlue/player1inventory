import { createContext, useCallback, useContext, useState } from 'react'
import {
  type RegisterSaveControl,
  type SaveControl,
  useSaveControlState,
} from './useSaveControl'

interface LocationLayoutContextValue {
  isDirty: boolean
  registerDirtyState: (dirty: boolean) => void
  /**
   * The Info tab's save, for the unsaved-changes dialog's Save button
   * (`components/shared/UnsavedChangesDialog`). `null` while no form is
   * mounted. The Info tab registers it with `registerSaveControl`.
   */
  saveControl: SaveControl | null
  registerSaveControl: RegisterSaveControl
  /**
   * The place in the top bar where the Info tab's Save goes (design guide,
   * *Patterns › Forms*, *Save in the top bar*). The layout renders it and
   * registers it with `setSaveSlot`; the Info tab portals its Save there
   * (`TopBarSaveButton`). `null` until the top bar has mounted.
   */
  saveSlot: HTMLElement | null
  setSaveSlot: (element: HTMLElement | null) => void
  /**
   * The name the Info tab just saved, until the stored name shows it. The
   * list is read again after a save, so for a moment the stored name is
   * still the old one. The title and the Info tab both show this name
   * meanwhile. The layout sets it back to `null` when the stored name
   * matches.
   */
  savedName: string | null
  setSavedName: (name: string | null) => void
}

const LocationLayoutContext = createContext<LocationLayoutContextValue | null>(
  null,
)

/**
 * The state the location page's layout (`routes/settings/household/
 * locations/$id.tsx`) shares with its tabs. The same as `useTagLayout`, plus
 * `savedName`: the location page's title shows the name the Info tab just
 * saved at once.
 */
export function LocationLayoutProvider({
  children,
}: {
  children: React.ReactNode
}) {
  const [isDirty, setIsDirty] = useState(false)
  const { saveControl, registerSaveControl } = useSaveControlState()
  const [saveSlot, setSaveSlot] = useState<HTMLElement | null>(null)
  const [savedName, setSavedName] = useState<string | null>(null)

  const registerDirtyState = useCallback((dirty: boolean) => {
    setIsDirty(dirty)
  }, [])

  return (
    <LocationLayoutContext.Provider
      value={{
        isDirty,
        registerDirtyState,
        saveControl,
        registerSaveControl,
        saveSlot,
        setSaveSlot,
        savedName,
        setSavedName,
      }}
    >
      {children}
    </LocationLayoutContext.Provider>
  )
}

export function useLocationLayout() {
  const context = useContext(LocationLayoutContext)
  if (!context) {
    throw new Error(
      'useLocationLayout must be used within LocationLayoutProvider',
    )
  }
  return context
}
