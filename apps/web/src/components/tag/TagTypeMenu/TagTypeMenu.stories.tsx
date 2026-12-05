import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { screen, userEvent } from 'storybook/test'
import {
  mergePlannedRows,
  type TagBadgeRow,
} from '@/components/tag/TagTypeSection'
import { TagTypeMenu, type TagTypeMenuProps } from './TagTypeMenu'

// The stories draw `TagTypeMenu`, the part that reads no data.
// `StoredTagTypeMenu` only adds the stored rows from `useTagsWithDepth`, so
// the planned rows are merged here with the same `mergePlannedRows`.
const STORED: TagBadgeRow[] = [
  { id: 'snacks', names: { en: 'Snacks', tw: '零食' }, depth: 0 },
  { id: 'fruit', names: { en: 'Fruit', tw: '水果' }, depth: 0 },
  { id: 'apple', names: { en: 'Apple', tw: '蘋果' }, depth: 1 },
]
const WITH_NEW = mergePlannedRows(STORED, [
  { id: 'template:food', names: { en: 'Food & Dining', tw: '餐飲' } },
  {
    id: 'template:drinks',
    names: { en: 'Drinks', tw: '飲料' },
    parentId: 'template:food',
  },
])

// Keeps the selection, so a tag can be toggled
function Selectable(
  props: Omit<TagTypeMenuProps, 'shownIds' | 'onToggle'> & {
    initialShown?: string[]
  },
) {
  const { initialShown = [], ...rest } = props
  const [shown, setShown] = useState(initialShown)
  return (
    <div className="max-w-sm">
      <TagTypeMenu
        {...rest}
        shownIds={shown}
        onToggle={(id) =>
          setShown((prev) =>
            prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
          )
        }
      />
      <p id="tags-note" className="mt-2 text-sm text-foreground-muted">
        When you press Create, these are added to the household too.
      </p>
    </div>
  )
}

const meta: Meta<typeof Selectable> = {
  title: 'Components/Tag/TagTypeMenu',
  component: Selectable,
  parameters: { layout: 'padded' },
  args: {
    heading: { names: { en: 'Category', tw: '分類' } },
    rows: STORED,
    describedBy: 'tags-note',
  },
}

export default meta
type Story = StoryObj<typeof Selectable>

// Nothing chosen: the button says None
export const Default: Story = {}

// Two tags chosen, listed in menu order
export const WithSelection: Story = {
  args: { initialShown: ['apple', 'snacks'] },
}

// A template added two tags the household lacks: Drinks is chosen, its new
// parent Food & Dining is not (design T20)
export const WithNewTags: Story = {
  args: { rows: WITH_NEW, initialShown: ['template:drinks'] },
}

// A tag type the household lacks: the row's name is marked "new"
export const NewTagType: Story = {
  args: {
    heading: { names: { en: 'Preservation', tw: '保存方式' }, isNew: true },
    rows: mergePlannedRows(
      [],
      [{ id: 'template:fridge', names: { en: 'Refrigerated', tw: '冷藏' } }],
    ),
    initialShown: ['template:fridge'],
  },
}

// The page fixed Snacks on (Add Item from the tag's Items tab): Snacks is
// checked and cannot be turned off; the other tags still toggle
export const LockedTag: Story = {
  args: { initialShown: ['snacks'], lockedIds: ['snacks'] },
}

// Many tags chosen: the button cuts the list on screen
export const LongList: Story = {
  args: {
    rows: WITH_NEW,
    initialShown: STORED.map((row) => row.id).concat(
      WITH_NEW.filter((row) => row.isNew).map((row) => row.id),
    ),
  },
}

// The menu open, with the tree indent and the "new" marks
export const MenuOpen: Story = {
  args: { rows: WITH_NEW, initialShown: ['template:drinks'] },
  play: async () => {
    await userEvent.click(
      await screen.findByRole('button', { name: /^Category: / }),
    )
  },
}
