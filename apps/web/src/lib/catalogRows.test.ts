import { describe, expect, it } from 'vitest'
import type { Item, LocalizedNames, Tag } from '@/types'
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
    // The old name is TW Mandarin and the map has only `en`, so a merge of the
    // two would add a `tw` key and fail here.
    const tag: Tag = {
      id: 't1',
      name: '牛奶',
      names: { en: 'X' },
      typeId: 'tt1',
    }
    expect(withNames(tag).names).toEqual({ en: 'X' })
  })

  it('builds the map from the old name when the stored map holds no name', () => {
    const empty: Tag = { id: 't1', name: '牛奶', names: {}, typeId: 'tt1' }
    expect(withNames(empty).names).toEqual({ tw: '牛奶' })
    // Only an unknown language: nothing is left after `normaliseNames`
    const unknown = {
      ...empty,
      names: { fr: 'lait' } as unknown as LocalizedNames,
    }
    expect(withNames(unknown).names).toEqual({ tw: '牛奶' })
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
  it('reads an old note as the description, and drops note (T8)', () => {
    const out = withItemNames({
      ...item(),
      note: 'old note',
    } as Item)
    expect(out.description).toBe('old note')
    expect(Object.keys(out)).not.toContain('note')
  })

  it('keeps a stored description over an old note', () => {
    const out = withItemNames({
      ...item({ description: 'new text' }),
      note: 'old note',
    } as Item)
    expect(out.description).toBe('new text')
  })

  it('adds no description key to a row with neither field', () => {
    expect(Object.keys(withItemNames(item()))).not.toContain('description')
  })

  it('builds the name and both unit maps from the old fields', () => {
    const out = withItemNames(
      item({ name: 'Milk', packageUnit: '瓶', measurementUnit: 'ml' }),
    )
    expect(out.names).toEqual({ en: 'Milk' })
    expect(out.packageUnitNames).toEqual({ tw: '瓶' })
    expect(out.measurementUnitNames).toEqual({ en: 'ml' })
  })

  it('keeps an empty stored unit map: an empty unit map means "no unit"', () => {
    const out = withItemNames(
      item({ packageUnit: 'bottle', packageUnitNames: {} }),
    )
    expect(out.packageUnitNames).toEqual({})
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
