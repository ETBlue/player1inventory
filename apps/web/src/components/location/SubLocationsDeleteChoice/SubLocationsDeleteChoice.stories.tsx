import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import {
  SubLocationsDeleteChoice,
  type SubLocationsOnDelete,
} from './SubLocationsDeleteChoice'

// The sub-locations part of the location delete confirm (sub-locations plan
// task W1b.3). Demo data only.

const meta = {
  title: 'Components/Location/SubLocationsDeleteChoice',
  component: SubLocationsDeleteChoice,
  args: {
    locationName: 'Go bag',
    parentName: 'House',
    childNames: ['Power', 'First aid'],
    keepPeople: false,
    value: 'moveUp',
    onChange: () => {},
  },
  render: (args) => {
    const [value, setValue] = useState<SubLocationsOnDelete>(args.value)
    return (
      <div className="max-w-sm p-4">
        <SubLocationsDeleteChoice {...args} value={value} onChange={setValue} />
      </div>
    )
  },
} satisfies Meta<typeof SubLocationsDeleteChoice>

export default meta
type Story = StoryObj<typeof meta>

/** A sub-location with two sub-locations: they move up into House. */
export const InsideAParent: Story = {}

/** A top location in cloud: its sub-locations keep its people (N3). */
export const TopLocationCloud: Story = {
  args: {
    locationName: 'House',
    parentName: null,
    childNames: ['Go bag', 'Kitchen'],
    keepPeople: true,
  },
}

/** "Delete them too" chosen. */
export const DeleteThemToo: Story = { args: { value: 'delete' } }
