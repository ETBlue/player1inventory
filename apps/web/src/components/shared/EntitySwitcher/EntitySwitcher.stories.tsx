import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import {
  LOCATION_FOLDS_KEY,
  useLocationTreeRows,
} from '@/hooks/useLocationTreeRows'
import { locationSwitcherEntries } from '@/lib/entitySwitcherGroups'
import { TagColor } from '@/types'
import { EntitySwitcher, type EntitySwitcherGroup } from './EntitySwitcher'

const meta: Meta<typeof EntitySwitcher> = {
  title: 'Components/Shared/EntitySwitcher',
  component: EntitySwitcher,
  decorators: [
    (Story) => (
      <div className="w-80 border-b-2 border-accessory-default bg-background-surface px-3 py-2">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof EntitySwitcher>

const SHELVES: EntitySwitcherGroup[] = [
  {
    id: 'all',
    entries: [
      { id: 'fridge', label: 'Fridge door', names: { en: 'Fridge door' } },
      { id: 'pantry', label: 'Pantry top', names: { en: 'Pantry top' } },
      { id: 'snacks', label: 'Snacks', names: { en: 'Snacks', tw: '零食' } },
      { id: 'unsorted', label: 'Unsorted', nameClassName: 'normal-case' },
    ],
  },
]

const TAGS: EntitySwitcherGroup[] = [
  {
    id: 'category',
    heading: 'Category',
    entries: [
      { id: 'dairy', label: 'Dairy', color: TagColor.teal },
      { id: 'cheese', label: 'Cheese', depth: 1, color: TagColor.teal },
      { id: 'brie', label: 'Brie', depth: 2, color: TagColor.teal },
      { id: 'milk', label: 'Milk', depth: 1, color: TagColor.teal },
      { id: 'fruit', label: 'Fruit', color: TagColor.teal },
    ],
  },
  {
    id: 'storage',
    heading: 'Storage',
    entries: [
      { id: 'freezer', label: 'Freezer', color: TagColor.indigo },
      { id: 'fridge', label: 'Fridge', color: TagColor.indigo },
    ],
  },
]

function Stateful(props: {
  kind: 'shelf' | 'tag' | 'vendor'
  groups: EntitySwitcherGroup[]
  start: string
  nameClassName: string
}) {
  const all = props.groups.flatMap((g) => g.entries)
  const [current, setCurrent] = useState(props.start)
  const label = all.find((e) => e.id === current)?.label ?? ''
  return (
    <h1 className="min-w-0 text-base font-regular">
      <EntitySwitcher
        kind={props.kind}
        currentId={current}
        currentLabel={label}
        groups={props.groups}
        onSelect={setCurrent}
        nameClassName={props.nameClassName}
      />
    </h1>
  )
}

export const Shelves: Story = {
  render: () => (
    <Stateful
      kind="shelf"
      groups={SHELVES}
      start="pantry"
      nameClassName="capitalize"
    />
  ),
}

export const TagsGroupedByType: Story = {
  render: () => (
    <Stateful
      kind="tag"
      groups={TAGS}
      start="cheese"
      nameClassName="capitalize"
    />
  ),
}

export const VendorsKeepTheirCasing: Story = {
  render: () => (
    <Stateful
      kind="vendor"
      groups={[
        {
          id: 'all',
          entries: [
            { id: 'iherb', label: 'iHerb' },
            { id: '711', label: '7-Eleven' },
          ],
        },
      ]}
      start="iherb"
      nameClassName="normal-case"
    />
  ),
}

export const LongNameTruncates: Story = {
  decorators: [
    (Story) => (
      <div className="w-48">
        <Story />
      </div>
    ),
  ],
  render: () => (
    <Stateful
      kind="shelf"
      groups={[
        {
          id: 'all',
          entries: [
            {
              id: 'long',
              label: 'The very long shelf name beside the fridge',
            },
          ],
        },
      ]}
      start="long"
      nameClassName="capitalize"
    />
  ),
}

// Sub-locations (sub-locations plan PR W1a): the location page's switcher.
// House › Go bag › Power, House › Kitchen, and Car › Trunk box.
const LOCATIONS = [
  { id: 'house', name: 'House' },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'kitchen', name: 'Kitchen', parentId: 'house' },
  { id: 'car', name: 'Car' },
  { id: 'trunk', name: 'Trunk box', parentId: 'car' },
]

function LocationTreeHarness({ start }: { start: string }) {
  // Every story starts with the default fold states
  useState(() => localStorage.removeItem(LOCATION_FOLDS_KEY))
  const [current, setCurrent] = useState(start)
  const tree = useLocationTreeRows(LOCATIONS, current)
  const label = LOCATIONS.find((l) => l.id === current)?.name ?? ''
  return (
    <h1 className="min-w-0 text-base font-regular">
      <EntitySwitcher
        kind="location"
        currentId={current}
        currentLabel={label}
        groups={[
          { id: 'all', entries: locationSwitcherEntries(tree, current, label) },
        ]}
        onSelect={setCurrent}
        onToggle={tree.toggle}
        nameClassName="normal-case"
      />
    </h1>
  )
}

/** A top location is current: every branch is folded. */
export const LocationTree: Story = {
  render: () => <LocationTreeHarness start="car" />,
}

/** A location 2 levels deep is current: its branch is open. */
export const LocationTreeDeepCurrent: Story = {
  render: () => <LocationTreeHarness start="power" />,
}
