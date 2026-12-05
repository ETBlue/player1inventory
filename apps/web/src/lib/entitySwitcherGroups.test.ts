import { describe, expect, it } from 'vitest'
import type { NamedRow } from '@/lib/catalogNameRows'
import type { TagListGroup } from '@/lib/entityListOrder'
import { TagColor } from '@/types'
import { tagSwitcherGroups } from './entitySwitcherGroups'

const displayName = (row: NamedRow) => row.name ?? ''

function group(
  id: string,
  color: TagColor,
  tags: Array<{ id: string; name: string; depth: number }>,
): TagListGroup {
  return {
    tagType: { id, name: `Type ${id}`, color },
    tags: tags.map((tag) => ({ ...tag, typeId: id })),
    tagCount: tags.length,
  }
}

describe('tagSwitcherGroups', () => {
  it('gives every tag its own tag type color, and keeps depth and order', () => {
    const groups = tagSwitcherGroups(
      [
        group('a', TagColor.teal, [
          { id: 'dairy', name: 'Dairy', depth: 0 },
          { id: 'cheese', name: 'Cheese', depth: 1 },
        ]),
        group('b', TagColor.rose, [{ id: 'fridge', name: 'Fridge', depth: 0 }]),
      ],
      displayName,
    )

    expect(groups.map((g) => g.heading)).toEqual(['Type a', 'Type b'])
    expect(
      groups.flatMap((g) =>
        g.entries.map((e) => [e.id, e.color, e.depth ?? 0]),
      ),
    ).toEqual([
      ['dairy', TagColor.teal, 0],
      ['cheese', TagColor.teal, 1],
      ['fridge', TagColor.rose, 0],
    ])
  })

  it('leaves out a tag type with no tag', () => {
    const groups = tagSwitcherGroups(
      [
        group('empty', TagColor.blue, []),
        group('b', TagColor.rose, [{ id: 'fridge', name: 'Fridge', depth: 0 }]),
      ],
      displayName,
    )
    expect(groups.map((g) => g.id)).toEqual(['b'])
  })
})
