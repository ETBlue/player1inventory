import { beforeEach, describe, expect, it } from 'vitest'
import type { Prisma } from '@prisma/client'
import { createHouseholdWorld } from '../test/householdWorld.js'
import { assertTreeConsistent } from '../test/assertTreeConsistent.js'
import { LocationForeignKeyError, MissingTopLocationError, type FakeLocation } from '../test/stockFake.js'
import {
  deleteWithChildren,
  householdTree,
  moveSubtree,
  newLocationData,
  requireDepthFits,
  requireMoveAllowed,
} from './locationTree.js'

// The one writer of `Location.parentId` and `Location.topLocationId`
// (sub-locations plan PR S1, task S1.3), on the shared fakes. The location
// fake models the two self foreign keys (`NO ACTION`): a single delete of a
// parent with children fails; one `deleteMany` of a whole tree passes.

const world = createHouseholdWorld()
const tx = world.client as unknown as Prisma.TransactionClient

const T = new Date('2026-12-25T00:00:00.000Z')

function loc(id: string, parentId: string | null, topLocationId: string, householdId = 'hh-1'): FakeLocation {
  return { id, householdId, name: id, order: 0, parentId, topLocationId, createdAt: T, updatedAt: T }
}

// House › Go bag › Power, and a second top location Car (design fixture).
function seedTree(maxLocationDepth = 4) {
  world.reset()
  world.seedHouseholds({
    households: [
      { id: 'hh-1', name: 'One', ownerId: null, ownerGoneAt: null, stockFreshDays: 1, maxLocationDepth, createdAt: T, updatedAt: T } as never,
    ],
  })
  world.stock.reset(
    [loc('house', null, 'house'), loc('bag', 'house', 'house'), loc('power', 'bag', 'house'), loc('car', null, 'car')],
    [],
  )
}

const rows = () => world.stock.state.locations

beforeEach(() => seedTree())

describe('the location fake models the tree foreign keys', () => {
  it('refuses a create with no topLocationId', async () => {
    await expect(
      world.client.location.create({ data: { name: 'x', order: 0, householdId: 'hh-1' } }),
    ).rejects.toBeInstanceOf(MissingTopLocationError)
  })

  it('refuses a single delete of a parent that has a child', async () => {
    await expect(world.client.location.delete({ where: { id: 'bag' } })).rejects.toBeInstanceOf(
      LocationForeignKeyError,
    )
  })

  it('lets one deleteMany remove a whole tree', async () => {
    const { count } = await world.client.location.deleteMany({ where: { householdId: 'hh-1' } })
    expect(count).toBe(4)
  })
})

describe('newLocationData', () => {
  it('makes a top location its own top', async () => {
    const data = await newLocationData(tx, { householdId: 'hh-1' })
    expect(data.parentId).toBeNull()
    expect(data.topLocationId).toBe(data.id)
    await world.client.location.create({ data: { ...data, name: 'New', order: 0, householdId: 'hh-1' } })
    assertTreeConsistent(rows())
  })

  it('gives a sub-location the top of its parent', async () => {
    const data = await newLocationData(tx, { householdId: 'hh-1', parentId: 'power' })
    expect(data).toMatchObject({ parentId: 'power', topLocationId: 'house' })
    await world.client.location.create({ data: { ...data, name: 'Torch', order: 0, householdId: 'hh-1' } })
    assertTreeConsistent(rows())
  })

  it('refuses a parent deeper than the setting allows', async () => {
    seedTree(2)
    await expect(newLocationData(tx, { householdId: 'hh-1', parentId: 'power' })).rejects.toMatchObject({
      extensions: { code: 'BAD_USER_INPUT', reason: 'LOCATION_TREE_TOO_DEEP' },
    })
  })

  it('refuses a parent of another household with FORBIDDEN', async () => {
    world.stock.state.locations.push(loc('other', null, 'other', 'hh-2'))
    await expect(newLocationData(tx, { householdId: 'hh-1', parentId: 'other' })).rejects.toMatchObject({
      extensions: { code: 'FORBIDDEN' },
    })
  })
})

describe('moveSubtree', () => {
  it('moves a subtree to another tree and rewrites the top of every row in it', async () => {
    const tree = await householdTree(tx, 'hh-1')
    await moveSubtree(tx, tree, 'bag', 'car')
    expect(rows().find((r) => r.id === 'power')?.topLocationId).toBe('car')
    assertTreeConsistent(rows())
  })

  it('promotes a sub-location with its subtree', async () => {
    const tree = await householdTree(tx, 'hh-1')
    const result = await moveSubtree(tx, tree, 'bag', null)
    expect(result).toEqual({ fromTop: 'house', toTop: 'bag' })
    assertTreeConsistent(rows())
  })

  it('demotes a top location inside another tree', async () => {
    const tree = await householdTree(tx, 'hh-1')
    await moveSubtree(tx, tree, 'house', 'car')
    expect(rows().find((r) => r.id === 'power')?.topLocationId).toBe('car')
    assertTreeConsistent(rows())
  })

  it('keeps the top on a move inside one tree', async () => {
    const tree = await householdTree(tx, 'hh-1')
    const result = await moveSubtree(tx, tree, 'power', 'house')
    expect(result).toEqual({ fromTop: 'house', toTop: 'house' })
    assertTreeConsistent(rows())
  })
})

describe('requireMoveAllowed', () => {
  it('refuses a cycle and a tree that grows too deep', async () => {
    const tree = await householdTree(tx, 'hh-1')
    expect(() => requireMoveAllowed(tree, 'house', 'power', 8)).toThrow(
      expect.objectContaining({ extensions: expect.objectContaining({ reason: 'LOCATION_CYCLE' }) }),
    )
    expect(() => requireMoveAllowed(tree, 'house', 'car', 2)).toThrow(
      expect.objectContaining({ extensions: expect.objectContaining({ reason: 'LOCATION_TREE_TOO_DEEP' }) }),
    )
  })
})

describe('deleteWithChildren', () => {
  it('moves the children of a sub-location up into its parent', async () => {
    const tree = await householdTree(tx, 'hh-1')
    const result = await deleteWithChildren(tx, tree, 'bag', 'moveUp')
    expect(result).toEqual({ deleted: 1, promoted: [] })
    expect(rows().find((r) => r.id === 'power')?.parentId).toBe('house')
    assertTreeConsistent(rows())
  })

  it('makes the children of a top location into top locations', async () => {
    const tree = await householdTree(tx, 'hh-1')
    const result = await deleteWithChildren(tx, tree, 'house', 'moveUp')
    expect(result).toEqual({ deleted: 1, promoted: ['bag'] })
    expect(rows().find((r) => r.id === 'power')?.topLocationId).toBe('bag')
    assertTreeConsistent(rows())
  })

  it('deletes a whole subtree in one statement', async () => {
    const tree = await householdTree(tx, 'hh-1')
    const result = await deleteWithChildren(tx, tree, 'house', 'deleteAll')
    expect(result.deleted).toBe(3)
    expect(rows().map((r) => r.id)).toEqual(['car'])
    assertTreeConsistent(rows())
  })
})

describe('requireDepthFits', () => {
  it('names the deepest tree when the setting is below it', async () => {
    const tree = await householdTree(tx, 'hh-1')
    expect(() => requireDepthFits(tree, 2)).not.toThrow()
    expect(() => requireDepthFits(tree, 1)).toThrow(
      expect.objectContaining({
        extensions: expect.objectContaining({ reason: 'LOCATION_TREE_TOO_DEEP', locationName: 'house', depth: 2 }),
      }),
    )
  })
})

describe('assertTreeConsistent', () => {
  it('throws on a wrong copy', () => {
    expect(() =>
      assertTreeConsistent([loc('house', null, 'house'), loc('bag', 'house', 'house'), loc('power', 'bag', 'car')]),
    ).toThrow()
  })
})
