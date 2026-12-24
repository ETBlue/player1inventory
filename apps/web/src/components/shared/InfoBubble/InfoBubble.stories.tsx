import type { Meta, StoryObj } from '@storybook/react'
import { InfoBubble } from './InfoBubble'

const meta: Meta<typeof InfoBubble> = {
  title: 'Shared/InfoBubble',
  component: InfoBubble,
}

export default meta
type Story = StoryObj<typeof InfoBubble>

export const Closed: Story = {
  args: {
    label: 'About the Both ways section',
    children: (
      <p>
        These items have a nutrient that lowers inflammatory markers and a
        nutrient that raises them. The app does not weigh one against the other.
      </p>
    ),
  },
}

export const InALine: Story = {
  render: () => (
    <p className="flex items-center gap-1 text-sm">
      Both ways: 2 items also raise inflammatory markers
      <InfoBubble label="About the Both ways section">
        <p>Open a badge to see the sources, and decide for yourself.</p>
      </InfoBubble>
    </p>
  ),
}
