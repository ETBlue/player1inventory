import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { TagColor } from '@/types'
import {
  mergePlannedRows,
  type TagBadgeRow,
  TagTypeBadges,
  type TagTypeBadgesProps,
} from './TagTypeSection'

// The stories draw `TagTypeBadges`, the part that reads no data.
// `TagTypeSection` only adds the stored rows from `useTagsWithDepth`, so
// the planned rows are merged here with the same `mergePlannedRows`.
const STORED: TagBadgeRow[] = [
  { id: 'plant', names: { en: 'Plant based', tw: '植物性' }, depth: 0 },
  { id: 'vegan', names: { en: 'Vegan', tw: '純素' }, depth: 1 },
  { id: 'meat', names: { en: 'Meat', tw: '肉類' }, depth: 0 },
]

// Keeps the selection, so a badge can be pressed
function Selectable(
  props: Omit<TagTypeBadgesProps, 'shownIds' | 'onToggle'> & {
    initialShown?: string[]
  },
) {
  const { initialShown = [], ...rest } = props
  const [shown, setShown] = useState(initialShown)
  return (
    <div className="max-w-sm">
      <TagTypeBadges
        {...rest}
        shownIds={shown}
        onToggle={(id) =>
          setShown((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          )
        }
      />
    </div>
  )
}

const meta: Meta<typeof Selectable> = {
  title: 'Components/Tag/TagTypeSection',
  component: Selectable,
  parameters: { layout: 'padded' },
  args: {
    heading: { names: { en: 'Diet', tw: '飲食' }, color: TagColor.green },
    rows: STORED,
  },
}

export default meta
type Story = StoryObj<typeof Selectable>

// The item Tags tab: nothing selected, with New Tag
export const Default: Story = {
  args: { onAddTag: () => {} },
}

// Vegan is selected
export const WithSelection: Story = {
  args: { initialShown: ['vegan'], onAddTag: () => {} },
}

// Add Item after a template pick: "Lacto" will be created under "Plant
// based". It is selected and marked "new", and it names the note
export const WithPlannedRows: Story = {
  args: {
    headingLevel: 3,
    rows: mergePlannedRows(STORED, [
      {
        id: 'template:lacto',
        names: { en: 'Lacto', tw: '奶素' },
        parentId: 'plant',
      },
    ]),
    initialShown: ['template:lacto'],
    describedBy: 'new-rows-note',
  },
}

// A tag type the household does not have yet: the heading is marked too
export const NewTagType: Story = {
  args: {
    heading: {
      names: { en: 'Storage', tw: '保存方式' },
      color: TagColor.blue,
      isNew: true,
    },
    headingLevel: 3,
    rows: mergePlannedRows(
      [],
      [{ id: 'template:fridge', names: { en: 'Fridge', tw: '冷藏' } }],
    ),
    initialShown: ['template:fridge'],
  },
}

// A household member: the badges are aria-disabled, and no New Tag
export const ReadOnly: Story = {
  args: { initialShown: ['meat'], readOnly: true },
}
