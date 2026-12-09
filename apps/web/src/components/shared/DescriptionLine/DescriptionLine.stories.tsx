import type { Meta, StoryObj } from '@storybook/react'
import { DescriptionLine } from '.'

const meta = {
  title: 'Components/Shared/DescriptionLine',
  component: DescriptionLine,
  parameters: { layout: 'padded' },
  decorators: [
    (Story) => (
      <div className="w-72 border border-accessory p-2">
        <p className="font-medium">Costco</p>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof DescriptionLine>

export default meta
type Story = StoryObj<typeof meta>

// A short description: one muted line under the name.
export const Short: Story = {
  args: { text: 'Bulk buys only. Bring the member card.' },
}

// A long text with a line break: one line, cut with "…".
export const LongWithLineBreak: Story = {
  args: {
    text: 'Open 8:00 to 22:00 on weekdays and 9:00 to 21:00 on weekends.\nParking is behind the shop, next to the gas station.',
  },
}

// No description: nothing renders, so the row has no empty line.
export const NoDescription: Story = { args: { text: undefined } }
