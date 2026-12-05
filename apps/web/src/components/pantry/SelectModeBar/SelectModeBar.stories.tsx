import type { Meta, StoryObj } from '@storybook/react'
import { SelectModeBar } from '.'

// The bottom bar of Select mode (bulk edit items, design B6, B7).
const meta: Meta<typeof SelectModeBar> = {
  title: 'Components/Pantry/SelectModeBar',
  component: SelectModeBar,
  args: {
    onSelectAllShown: () => {},
    onCancel: () => {},
    onEdit: () => {},
  },
}
export default meta
type Story = StoryObj<typeof SelectModeBar>

export const ThreeSelected: Story = { args: { count: 3 } }

// Nothing picked yet: Edit is off.
export const NoneSelected: Story = { args: { count: 0 } }

// More than 200 picked: Edit is off, with a note (review M1).
export const TooManySelected: Story = { args: { count: 201 } }
