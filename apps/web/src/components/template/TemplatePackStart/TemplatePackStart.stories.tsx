import type { Meta, StoryObj } from '@storybook/react'
import { fn } from 'storybook/test'
import { TemplatePackStart } from './TemplatePackStart'

const meta = {
  title: 'Components/Template/TemplatePackStart',
  component: TemplatePackStart,
  args: { onPick: fn() },
  decorators: [
    (Story) => (
      <div className="max-w-sm p-4">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof TemplatePackStart>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {}
