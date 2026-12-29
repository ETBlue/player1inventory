import { renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { PantryItem } from '@/types'
import { usePantryBulkEdit } from './usePantryBulkEdit'

// Who gets Mark as checked (sub-locations plan PR W3, task W3.2): a person
// who may change stock at the active location (`participant` or higher)
// where a place on screen has "Not checked" on. A viewer never does. The
// hooks around it are mocked, so only the rule of `usePantryBulkEdit` runs.

const rights = vi.hoisted(() => ({ canEditHere: true }))
const switches = vi.hoisted(() => ({ warnNotChecked: true }))

vi.mock('./useActiveLocationRights', () => ({
  useActiveLocationRights: () => ({ canEditHere: rights.canEditHere }),
}))
vi.mock('./useActiveLocation', () => ({
  useActiveLocation: () => ({ activeLocationId: 'house' }),
}))
vi.mock('./useActiveLocationName', () => ({
  useActiveLocationName: () => 'House',
}))
vi.mock('./useBulkItemEdit', () => ({
  useBulkItemEdit: () => ({ access: undefined, save: vi.fn() }),
}))
vi.mock('./useMarkStockChecked', () => ({
  useMarkStockChecked: () => ({ mark: vi.fn(), isPending: false }),
}))
vi.mock('./useSubLocationView', () => ({
  useSubLocationView: () => ({ placeIds: ['house', 'bag'] }),
}))
vi.mock('./useLocations', () => ({
  useLocations: () => ({
    data: [
      { id: 'house', name: 'House', order: 0 },
      {
        id: 'bag',
        name: 'Go bag',
        parentId: 'house',
        order: 1,
        warnNotChecked: switches.warnNotChecked,
      },
      // Another tree's switch never counts
      { id: 'car', name: 'Car', order: 2, warnNotChecked: true },
    ],
  }),
}))

const items: PantryItem[] = []

describe('who gets Mark as checked', () => {
  beforeEach(() => {
    rights.canEditHere = true
    switches.warnNotChecked = true
  })

  it('location participant gets it where a place on screen has "Not checked" on', () => {
    const { result } = renderHook(() => usePantryBulkEdit(items))
    expect(result.current.markChecked).toBeTypeOf('function')
  })

  it('location viewer never gets it', () => {
    rights.canEditHere = false
    const { result } = renderHook(() => usePantryBulkEdit(items))
    expect(result.current.markChecked).toBeUndefined()
  })

  it('user does not get it when only another tree has "Not checked" on', () => {
    switches.warnNotChecked = false
    const { result } = renderHook(() => usePantryBulkEdit(items))
    expect(result.current.markChecked).toBeUndefined()
  })
})
