import type { Meta, StoryObj } from '@storybook/react'
import { StickyNote } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { WarningDot } from './WarningDot'

// The warning dot (sub-locations PR W3) on a top bar icon button, as on the
// Pantry notes button and the compact location switcher. Demo data only.

const meta = {
  title: 'Components/Shared/WarningDot',
  component: WarningDot,
  parameters: { layout: 'padded' },
} satisfies Meta<typeof WarningDot>

export default meta
type Story = StoryObj<typeof meta>

/** On the notes button: the name says "needs attention" too. */
export const OnNotesButton: Story = {
  render: () => (
    <Button
      variant="neutral-ghost"
      size="icon"
      className="relative"
      aria-label="Notes, needs attention"
    >
      <StickyNote />
      <WarningDot />
    </Button>
  ),
}

/** On the compact location switcher button ("H" for House). */
export const OnSwitcherButton: Story = {
  render: () => (
    <Button
      variant="neutral"
      size="icon"
      className="relative"
      aria-label="Switch location (current: House), needs attention"
    >
      <span aria-hidden="true" className="text-sm font-medium">
        H
      </span>
      <WarningDot />
    </Button>
  ),
}

/** A new note AND a warning: one dot, left half "new", right half warning. */
export const SplitWithNew: Story = {
  render: () => (
    <Button
      variant="neutral"
      size="icon"
      className="relative"
      aria-label="Notes, new, needs attention"
    >
      <StickyNote className="fill-current" />
      <WarningDot withNew />
    </Button>
  ),
}
