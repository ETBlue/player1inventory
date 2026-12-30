import { describe, expect, it } from 'vitest'
import { splitBySaved } from './savedFirst'

const rows = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]

describe('splitBySaved', () => {
  it('puts the saved rows first, each group in the given order', () => {
    const { saved, others } = splitBySaved(rows, new Set(['c', 'a']))
    expect(saved.map((r) => r.id)).toEqual(['a', 'c'])
    expect(others.map((r) => r.id)).toEqual(['b', 'd'])
  })

  it('keeps every row when nothing is saved', () => {
    const { saved, others } = splitBySaved(rows, new Set())
    expect(saved).toEqual([])
    expect(others.map((r) => r.id)).toEqual(['a', 'b', 'c', 'd'])
  })
})
