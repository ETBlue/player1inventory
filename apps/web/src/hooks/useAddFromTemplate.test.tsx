// Where the stock box of "Add from template" stocks (design 7.2 step 3,
// 7.3.1). The rule is in `useTemplateStockTarget`; its four inputs are
// replaced here, so each case changes one of them.
import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_LOCATION_ID } from '@/types'
import { useTemplateStockTarget } from './useAddFromTemplate'

const state = vi.hoisted(() => ({
  mode: 'cloud' as 'cloud' | 'local',
  activeLocationId: 'local',
  activeLocation: undefined as { id: string; name: string } | undefined,
  locations: undefined as { id: string; name: string }[] | undefined,
  locationsLoading: false,
  canEditHere: true,
}))

vi.mock('./useDataMode', () => ({
  useDataMode: () => ({ mode: state.mode, setMode: () => {} }),
}))
vi.mock('./useActiveLocation', () => ({
  useActiveLocation: () => ({
    activeLocationId: state.activeLocationId,
    activeLocation: state.activeLocation,
    setActiveLocationId: () => {},
  }),
}))
vi.mock('./useLocations', () => ({
  useLocations: () => ({
    data: state.locations,
    isLoading: state.locationsLoading,
  }),
}))
vi.mock('./useActiveLocationRights', () => ({
  useActiveLocationRights: () => ({
    canEditHere: state.canEditHere,
    isViewerHere: !state.canEditHere,
  }),
}))

const garage = { id: 'loc-garage', name: 'Garage' }

beforeEach(() => {
  state.mode = 'cloud'
  state.activeLocationId = garage.id
  state.activeLocation = garage
  state.locations = [garage]
  state.locationsLoading = false
  state.canEditHere = true
})

const target = () => renderHook(() => useTemplateStockTarget()).result.current

describe('useTemplateStockTarget', () => {
  it('names the active cloud location when the person may write stock there', () => {
    expect(target()).toEqual({
      state: 'ready',
      locationId: garage.id,
      locationName: 'Garage',
    })
  })

  it('waits while the cloud location list loads', () => {
    state.locations = undefined
    state.locationsLoading = true
    expect(target()).toEqual({ state: 'waiting' })
  })

  it("never stocks at the 'local' sentinel in cloud: it waits for the provider to move the id", () => {
    // Given the list has loaded, but the active id is still the sentinel
    state.activeLocationId = DEFAULT_LOCATION_ID
    state.activeLocation = { id: DEFAULT_LOCATION_ID, name: 'My Home' }
    expect(target()).toEqual({ state: 'waiting' })
  })

  it('offers no box in a cloud household with no location', () => {
    state.locations = []
    state.activeLocation = undefined
    expect(target()).toEqual({ state: 'none' })
  })

  it('offers no box to a viewer of the active location', () => {
    state.canEditHere = false
    expect(target()).toEqual({ state: 'none' })
  })

  it('names the local default location in local mode', () => {
    state.mode = 'local'
    state.activeLocationId = DEFAULT_LOCATION_ID
    state.activeLocation = { id: DEFAULT_LOCATION_ID, name: 'My Home' }
    state.locations = [state.activeLocation]
    expect(target()).toEqual({
      state: 'ready',
      locationId: DEFAULT_LOCATION_ID,
      locationName: 'My Home',
    })
  })
})
