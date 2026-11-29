import { describe, expect, it } from 'vitest'
import type { Item, Tag } from '@/types'
import { withItemNames, withNames } from './catalogRows'

function item(overrides: Partial<Item> = {}): Item {
  return {
    id: 'item-1',
    name: 'Milk',
    tagIds: [],
    targetUnit: 'package',
    consumeAmount: 1,
    createdAt: new Date(0),
    updatedAt: new Date(0),
    ...overrides,
  }
}

describe('withNames', () => {
  it('builds the map from the old name when the row has none', () => {
    const tag: Tag = { id: 't1', name: '牛奶', typeId: 'tt1' }
    expect(withNames(tag).names).toEqual({ tw: '牛奶' })
  })

  it('keeps a stored map, also when the old name says something else', () => {
    // A row written after PR 3 holds both. The map wins: `name` is a mirror.
    const tag: Tag = {
      id: 't1',
      name: 'Y',
      names: { en: 'X', tw: '牛奶' },
      typeId: 'tt1',
    }
    expect(withNames(tag).names).toEqual({ en: 'X', tw: '牛奶' })
  })

  it('gives an empty map for a row with a blank name', () => {
    const tag: Tag = { id: 't1', name: '  ', typeId: 'tt1' }
    expect(withNames(tag).names).toEqual({})
  })

  it('keeps every other field and does not change the row it was given', () => {
    const tag: Tag = { id: 't1', name: 'Dairy', typeId: 'tt1', parentId: 'p' }
    const out = withNames(tag)
    expect(out).toEqual({
      id: 't1',
      name: 'Dairy',
      names: { en: 'Dairy' },
      typeId: 'tt1',
      parentId: 'p',
    })
    expect(Object.keys(tag)).not.toContain('names')
  })
})

describe('withItemNames', () => {
  it('builds the name and both unit maps from the old fields', () => {
    const out = withItemNames(
      item({ name: 'Milk', packageUnit: '瓶', measurementUnit: 'ml' }),
    )
    expect(out.names).toEqual({ en: 'Milk' })
    expect(out.packageUnitNames).toEqual({ tw: '瓶' })
    expect(out.measurementUnitNames).toEqual({ en: 'ml' })
  })

  it('gives empty unit maps to an item with no units', () => {
    const out = withItemNames(item())
    expect(out.packageUnitNames).toEqual({})
    expect(out.measurementUnitNames).toEqual({})
  })

  it('keeps stored unit maps', () => {
    const out = withItemNames(
      item({
        packageUnit: 'bottle',
        packageUnitNames: { en: 'bottle', tw: '瓶' },
        measurementUnit: 'ml',
        measurementUnitNames: { en: 'ml', tw: '毫升' },
      }),
    )
    expect(out.packageUnitNames).toEqual({ en: 'bottle', tw: '瓶' })
    expect(out.measurementUnitNames).toEqual({ en: 'ml', tw: '毫升' })
  })
})
