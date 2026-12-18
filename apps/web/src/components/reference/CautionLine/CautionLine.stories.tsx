import type { Meta, StoryObj } from '@storybook/react'
import { CautionLine } from '.'

const meta = {
  title: 'Components/Reference/CautionLine',
  component: CautionLine,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof CautionLine>

export default meta
type Story = StoryObj<typeof meta>

// Under the Effects list and on the effect link tabs
export const Default: Story = {}

// In a narrow column (a phone): the text wraps under the icon's line
export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div className="w-64">
        <Story />
      </div>
    ),
  ],
}
