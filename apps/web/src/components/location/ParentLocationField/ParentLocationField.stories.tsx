import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { moveTargets } from '@/lib/locationMove'
import { ParentLocationField } from './ParentLocationField'

// "Parent location" of the location Info tab (owner review of #732). Demo
// data only: House › Go bag › Power, House › Kitchen, Car › Trunk box, and
// Office. The field moves Go bag.

const ROWS = [
  { id: 'house', name: 'House', parentId: null },
  { id: 'bag', name: 'Go bag', parentId: 'house' },
  { id: 'power', name: 'Power', parentId: 'bag' },
  { id: 'kitchen', name: 'Kitchen', parentId: 'house' },
  { id: 'car', name: 'Car', parentId: null },
  { id: 'trunk', name: 'Trunk box', parentId: 'car' },
  { id: 'office', name: 'Office', parentId: null },
]

const meta = {
  title: 'Components/Location/ParentLocationField',
  component: ParentLocationField,
  args: {
    id: 'parent-location',
    locationName: 'Go bag',
    targets: moveTargets(ROWS, 'bag', 4),
    maxDepth: 4,
    value: 'house',
    onChange: () => {},
  },
  // The picked value lives in the story, so a pick shows in the trigger
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-sm p-4">
        <ParentLocationField
          {...args}
          value={value}
          onChange={(next) => {
            setValue(next)
            args.onChange(next)
          }}
        />
      </div>
    )
  },
} satisfies Meta<typeof ParentLocationField>

export default meta
type Story = StoryObj<typeof meta>

/** Go bag is inside House. Go bag and Power are off: a loop. */
export const Default: Story = {}

/** Two levels allowed: Go bag (with Power) cannot go one level deeper. */
export const TooDeep: Story = {
  args: { targets: moveTargets(ROWS, 'bag', 2), maxDepth: 2 },
}

/** Cloud: the person organizes House and Office, not Car. */
export const NotOrganizerOfCar: Story = {
  args: {
    targets: moveTargets(ROWS, 'bag', 4, (top) => top !== 'car'),
  },
}

/** A person who may not move Go bag sees the field, off. */
export const ReadOnly: Story = {
  args: { disabled: true },
}

/** The local default location always stays at the top. */
export const DefaultLocation: Story = {
  args: {
    locationName: 'My Home',
    targets: moveTargets(
      [{ id: 'home', name: 'My Home', parentId: null }, ...ROWS],
      'home',
      4,
    ),
    value: null,
    disabled: true,
    note: 'My Home always stays a top location.',
  },
}
