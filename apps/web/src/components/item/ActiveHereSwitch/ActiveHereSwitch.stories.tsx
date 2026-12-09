import type { Meta, StoryObj } from '@storybook/react'
import { ActiveHereSwitch } from './ActiveHereSwitch'

const meta: Meta<typeof ActiveHereSwitch> = {
  title: 'Components/Item/ActiveHereSwitch',
  component: ActiveHereSwitch,
  args: {
    id: 'storyIsActive',
    locationName: 'my Garage',
    onCheckedChange: () => {},
  },
  parameters: {
    layout: 'centered',
  },
  decorators: [
    (Story) => (
      <div className="w-80">
        <Story />
      </div>
    ),
  ],
}

export default meta
type Story = StoryObj<typeof ActiveHereSwitch>

// The quick edit dialog: no hint.
export const On: Story = {
  name: 'On — no hint (quick edit dialog)',
  args: { checked: true },
}

export const Off: Story = {
  name: 'Off — no hint',
  args: { checked: false },
}

// The item Stock tab: the hint under the row.
export const WithHint: Story = {
  name: 'On — with hint (item Stock tab)',
  args: { checked: true, showHint: true },
}

// A location viewer on the Stock tab.
export const Disabled: Story = {
  name: 'Disabled — read only',
  args: { checked: true, showHint: true, disabled: true },
}

// A bulk edit where the picked items differ (design 2026-12-05, B9).
export const Mixed: Story = {
  name: 'Mixed — bulk edit',
  args: { checked: false, mixed: true },
}
