import { act, renderHook } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { LocationLayoutProvider, useLocationLayout } from './useLocationLayout'

const wrapper = ({ children }: { children: React.ReactNode }) => (
  <LocationLayoutProvider>{children}</LocationLayoutProvider>
)

describe('useLocationLayout', () => {
  it('throws error when used outside provider', () => {
    expect(() => {
      renderHook(() => useLocationLayout())
    }).toThrow('useLocationLayout must be used within LocationLayoutProvider')
  })

  it('updates isDirty when registerDirtyState is called', () => {
    const { result } = renderHook(() => useLocationLayout(), { wrapper })
    expect(result.current.isDirty).toBe(false)

    act(() => result.current.registerDirtyState(true))
    expect(result.current.isDirty).toBe(true)

    act(() => result.current.registerDirtyState(false))
    expect(result.current.isDirty).toBe(false)
  })

  it('keeps the saved name until it is cleared', () => {
    const { result } = renderHook(() => useLocationLayout(), { wrapper })
    expect(result.current.savedName).toBeNull()

    act(() => result.current.setSavedName('Cabin'))
    expect(result.current.savedName).toBe('Cabin')

    act(() => result.current.setSavedName(null))
    expect(result.current.savedName).toBeNull()
  })

  it('holds the registered save control', async () => {
    const { result } = renderHook(() => useLocationLayout(), { wrapper })
    expect(result.current.saveControl).toBeNull()

    const save = async () => true
    act(() => result.current.registerSaveControl({ canSave: true, save }))
    expect(result.current.saveControl?.canSave).toBe(true)
    await expect(result.current.saveControl?.save()).resolves.toBe(true)
  })
})
