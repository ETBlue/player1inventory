import type { Meta, StoryObj } from '@storybook/react'
import { Badge } from '@/components/ui/badge'
import { TAG_TREE_INDENT, TagTreeLines } from './TagTreeLines'

const meta: Meta<typeof TagTreeLines> = {
  title: 'Components/Tag/TagTreeLines',
  component: TagTreeLines,
}

export default meta
type Story = StoryObj<typeof TagTreeLines>

const ROWS = [
  { id: 'dairy', label: 'Dairy', depth: 0 },
  { id: 'cheese', label: 'Cheese', depth: 1 },
  { id: 'brie', label: 'Brie', depth: 2 },
  { id: 'milk', label: 'Milk', depth: 1 },
  { id: 'fruit', label: 'Fruit', depth: 0 },
]

/** The tag switcher's rows: pills over the lines, 4px row padding. */
export const UnderPills: Story = {
  render: () => (
    <div className="w-64 bg-background-surface p-2">
      {ROWS.map((row) => (
        <div key={row.id} className="px-3 py-1">
          <span
            className="relative flex items-center"
            style={{ marginLeft: row.depth * TAG_TREE_INDENT }}
          >
            <TagTreeLines
              depth={row.depth}
              inset={8}
              stubWidth={8}
              rowGap={8}
            />
            <Badge variant="teal-inverse" className="relative z-10">
              {row.label}
            </Badge>
          </span>
        </div>
      ))}
    </div>
  ),
}
