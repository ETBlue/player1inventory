import type { Meta, StoryObj } from '@storybook/react'
import { NoteMark } from '.'

const meta = {
  title: 'Components/Notes/NoteMark',
  component: NoteMark,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof NoteMark>

export default meta
type Story = StoryObj<typeof meta>

// The small icon a group card or a cart card shows when it has a note here.
export const Default: Story = {}
