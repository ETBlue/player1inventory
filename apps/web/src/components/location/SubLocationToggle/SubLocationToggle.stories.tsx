import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { SubLocationViewChoice } from '@/lib/subLocationView'
import { SubLocationToggle } from './SubLocationToggle'

// The "Include sub-locations" toggle button of the Pantry header
// (sub-locations plan PR W2; a toggle button since the owner review of
// #775). The choice lives in the story, so a press shows at once.

const meta = {
  title: 'Components/Location/SubLocationToggle',
  component: SubLocationToggle,
  args: {
    includeSubLocations: true,
    onChange: () => {},
  },
  render: function Render(args) {
    const [choice, setChoice] = useState<SubLocationViewChoice>({
      includeSubLocations: args.includeSubLocations,
    })
    return (
      <div className="flex justify-end p-4">
        <SubLocationToggle
          {...args}
          {...choice}
          onChange={(change) => {
            setChoice((prev) => ({ ...prev, ...change }))
            args.onChange(change)
          }}
        />
      </div>
    )
  },
} satisfies Meta<typeof SubLocationToggle>

export default meta
type Story = StoryObj<typeof meta>

/** The default (owner answer N5): on, so the button is inverted. */
export const On: Story = {}

/** Off: the location's own items only. */
export const Off: Story = {
  args: { includeSubLocations: false },
}
