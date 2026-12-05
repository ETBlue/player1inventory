import type { Meta, StoryObj } from '@storybook/react'
import { SelectModeButton } from '.'

// The Select toggle of the pantry item lists (bulk edit items, design B2, B5).
const meta: Meta<typeof SelectModeButton> = {
  title: 'Components/Pantry/SelectModeButton',
  component: SelectModeButton,
  args: { onToggle: () => {} },
}
export default meta
type Story = StoryObj<typeof SelectModeButton>

export const Off: Story = { args: { active: false } }

// Select mode is on: the button shows pressed.
export const On: Story = { args: { active: true } }
