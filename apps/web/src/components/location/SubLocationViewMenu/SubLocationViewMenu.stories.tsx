import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import type { SubLocationViewChoice } from '@/lib/subLocationView'
import { SubLocationViewMenu } from './SubLocationViewMenu'

// The sub-locations choice of the Pantry header (sub-locations plan PR W2).
// Demo data only: the location "Go bag". The choice lives in the story, so a
// pick shows at once.

const meta = {
  title: 'Components/Location/SubLocationViewMenu',
  component: SubLocationViewMenu,
  args: {
    locationName: 'Go bag',
    includeSubLocations: true,
    includeSubLocationWarnings: true,
    onChange: () => {},
  },
  render: function Render(args) {
    const [choice, setChoice] = useState<SubLocationViewChoice>({
      includeSubLocations: args.includeSubLocations,
      includeSubLocationWarnings: args.includeSubLocationWarnings,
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

/** The default (owner answer N5): sub-locations and their warnings. */
export const Default: Story = {}

/** Sub-locations without their warnings. */
export const WarningsOff: Story = {
  args: { includeSubLocationWarnings: false },
}

/** "{name} only": the warnings switch is turned off. */
export const OwnOnly: Story = {
  args: { includeSubLocations: false },
}
