import { describe, expect, it } from 'vitest'
import { accessChange, moveTargets, newLocationParents } from './locationMove'

// House › Go bag › Power, House › Kitchen, and Car (another tree).
const ROWS = [
  { id: 'house', name: 'House', parentId: null },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'kitchen', name: 'Kitchen', parentId: 'house' },
  { id: 'car', name: 'Car', parentId: null },
]

describe('moveTargets', () => {
  it('offers the top level first, then every location in tree order', () => {
    const ids = moveTargets(ROWS, 'bag', 4).map((t) => t.id)
    expect(ids).toEqual([null, 'house', 'bag', 'power', 'kitchen', 'car'])
  })

  it('shows the location and its sub-locations as inside, never as a choice', () => {
    const targets = moveTargets(ROWS, 'bag', 4)
    expect(targets.find((t) => t.id === 'bag')?.status).toBe('inside')
    expect(targets.find((t) => t.id === 'power')?.status).toBe('inside')
  })

  it('marks the current parent, and indents by depth', () => {
    const targets = moveTargets(ROWS, 'bag', 4)
    expect(targets.find((t) => t.id === 'house')).toMatchObject({
      status: 'current',
      depth: 0,
    })
    expect(targets.find((t) => t.id === 'kitchen')).toMatchObject({
      status: 'ok',
      depth: 1,
    })
  })

  it('shows a too-deep target as tooDeep, not hidden', () => {
    // Go bag is 1 level high; inside Kitchen it would reach level 3
    const targets = moveTargets(ROWS, 'bag', 2)
    expect(targets.find((t) => t.id === 'kitchen')?.status).toBe('tooDeep')
    expect(targets.find((t) => t.id === 'car')?.status).toBe('ok')
  })

  it('shows another tree where the person is not an organizer as notOrganizer', () => {
    const targets = moveTargets(ROWS, 'bag', 4, (top) => top === 'house')
    expect(targets.find((t) => t.id === 'car')).toMatchObject({
      status: 'notOrganizer',
      topName: 'Car',
    })
    // The same tree needs no second check
    expect(targets.find((t) => t.id === 'kitchen')?.status).toBe('ok')
  })
})

describe('newLocationParents', () => {
  it('offers None first, then every location in tree order', () => {
    const ids = newLocationParents(ROWS, 4).map((t) => t.id)
    expect(ids).toEqual([null, 'house', 'bag', 'power', 'kitchen', 'car'])
    expect(newLocationParents(ROWS, 4).every((t) => t.status === 'ok')).toBe(
      true,
    )
  })

  it('shows a location at the depth limit as tooDeep, not hidden', () => {
    // Two levels: Power is at level 2, so nothing more fits inside it
    const targets = newLocationParents(ROWS, 2)
    expect(targets.find((t) => t.id === 'power')?.status).toBe('tooDeep')
    expect(targets.find((t) => t.id === 'bag')?.status).toBe('ok')
  })

  it('shows a tree where the person is not an organizer as notOrganizer', () => {
    const targets = newLocationParents(ROWS, 4, (top) => top === 'house')
    expect(targets.find((t) => t.id === 'car')).toMatchObject({
      status: 'notOrganizer',
      topName: 'Car',
    })
    expect(targets.find((t) => t.id === 'power')?.status).toBe('ok')
    expect(targets[0]?.status).toBe('ok')
  })
})

describe('accessChange', () => {
  it('lists who gains and who loses access', () => {
    const p = (userId: string) => ({
      userId,
      displayName: userId,
      role: 'viewer',
    })
    const { gain, loss } = accessChange([p('a'), p('b')], [p('b'), p('c')])
    expect(gain.map((x) => x.userId)).toEqual(['c'])
    expect(loss.map((x) => x.userId)).toEqual(['a'])
  })
})
