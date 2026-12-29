import type { Meta, StoryObj } from '@storybook/react'
import { LocationWarningMark } from './LocationWarningMark'

// The location warning mark (sub-locations plan PR W3, task W3.4), beside a
// location name as in the switcher. Demo data only.

const meta = {
  title: 'Components/Location/LocationWarningMark',
  component: LocationWarningMark,
  render: (args) => (
    <div className="flex items-center gap-1 text-sm">
      <span>Go bag</span>
      <LocationWarningMark {...args} />
    </div>
  ),
} satisfies Meta<typeof LocationWarningMark>

export default meta
type Story = StoryObj<typeof meta>

/** Nothing to look at: no mark. */
export const NoWarnings: Story = {
  args: { counts: { expiring: 0, notChecked: 0, low: 0 } },
}

/** One kind: 2 items expire soon. */
export const OneKind: Story = {
  args: { counts: { expiring: 2, notChecked: 0, low: 0 } },
}

/** All three kinds. */
export const AllKinds: Story = {
  args: { counts: { expiring: 2, notChecked: 1, low: 3 } },
}
