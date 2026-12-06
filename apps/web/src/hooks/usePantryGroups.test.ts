import { describe, expect, it } from 'vitest'
import { orderPantryGroups, UNSORTED_GROUP_ID } from './usePantryGroups'

const rows = [{ id: 'b' }, { id: 'a' }, { id: 'c' }, { id: 'd' }]
// `a` and `d` have nothing stocked here
const stocked = (id: string) => id === 'b' || id === 'c'

const ids = (entries: { id: string }[]) => entries.map((e) => e.id)

describe('orderPantryGroups', () => {
  it('puts the rows stocked here first, each half in the given order', () => {
    const entries = orderPantryGroups(rows, stocked, {
      shown: false,
      stockedHere: false,
    })
    expect(ids(entries)).toEqual(['b', 'c', 'a', 'd'])
    expect(entries.map((e) => e.stockedHere)).toEqual([
      true,
      true,
      false,
      false,
    ])
  })

  it('puts the unsorted group after the stocked rows when it is stocked here', () => {
    const entries = orderPantryGroups(rows, stocked, {
      shown: true,
      stockedHere: true,
    })
    expect(ids(entries)).toEqual(['b', 'c', UNSORTED_GROUP_ID, 'a', 'd'])
    expect(entries[2]?.row).toBeNull()
  })

  it('sinks the unsorted group to the end when nothing of it is here', () => {
    const entries = orderPantryGroups(rows, stocked, {
      shown: true,
      stockedHere: false,
    })
    expect(ids(entries)).toEqual(['b', 'c', 'a', 'd', UNSORTED_GROUP_ID])
  })

  it('leaves the unsorted group out when it is not shown', () => {
    const entries = orderPantryGroups(rows, stocked, {
      shown: false,
      stockedHere: true,
    })
    expect(ids(entries)).not.toContain(UNSORTED_GROUP_ID)
  })
})
