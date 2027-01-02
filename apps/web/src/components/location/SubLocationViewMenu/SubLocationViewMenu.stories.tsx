import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { SubLocationViewChoice } from '@/lib/subLocationView'
import { SubLocationViewMenu } from './SubLocationViewMenu'

// The sub-locations switch of the Pantry header (sub-locations plan PR W2;
// one switch since the owner request of 2027-01-02). The choice lives in the
// story, so a press shows at once.

const meta = {
  title: 'Components/Location/SubLocationViewMenu',
  component: SubLocationViewMenu,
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
        <SubLocationViewMenu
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
} satisfies Meta<typeof SubLocationViewMenu>

export default meta
type Story = StoryObj<typeof meta>

/** The default (owner answer N5): sub-locations included. */
export const Default: Story = {}

/** The switch off: the location's own items only. */
export const OwnOnly: Story = {
  args: { includeSubLocations: false },
}
