import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { LocationDepthSetting } from './LocationDepthSetting'

// "Levels inside a location" on Settings › Locations (sub-locations plan
// task W1b.5). Demo data only.

const meta = {
  title: 'Components/Location/LocationDepthSetting',
  component: LocationDepthSetting,
  args: {
    value: 4,
    canChange: true,
    roleKnown: true,
    onChange: () => {},
  },
  render: (args) => {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-md">
        <LocationDepthSetting {...args} value={value} onChange={setValue} />
      </div>
    )
  },
} satisfies Meta<typeof LocationDepthSetting>

export default meta
type Story = StoryObj<typeof meta>

/** An owner or manager may change it. */
export const Editable: Story = {}

/** A household member sees the value, turned off, and why. */
export const ReadOnly: Story = { args: { canChange: false } }

/** A refused value names the deeper tree. */
export const Refused: Story = {
  args: {
    error:
      'Go bag is 3 levels deep. Move some of its sub-locations up first, or keep a higher number.',
  },
}
