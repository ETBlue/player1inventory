import type { Meta, StoryObj } from '@storybook/react'
import { useState } from 'react'
import { CheckedOnlyEmpty, CheckedOnlyToggle } from '.'

const meta = {
  title: 'Components/Shared/CheckedOnlyToggle',
  component: CheckedOnlyToggle,
  args: { pressed: false, onToggle: () => {} },
} satisfies Meta<typeof CheckedOnlyToggle>

export default meta
type Story = StoryObj<typeof meta>

// Off: a ghost icon button
export const Off: Story = {}

// On: inverted, aria-pressed
export const On: Story = { args: { pressed: true } }

// Pressing it turns the view on and off
export const Interactive: Story = {
  render: () => {
    const [pressed, setPressed] = useState(false)
    return (
      <CheckedOnlyToggle
        pressed={pressed}
        onToggle={() => setPressed((p) => !p)}
      />
    )
  },
}

// The line under an empty "Checked only" list
export const Empty: Story = {
  render: () => <CheckedOnlyEmpty name="pancakes" capitalize />,
}
