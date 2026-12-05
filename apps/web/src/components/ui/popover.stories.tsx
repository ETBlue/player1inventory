import type { Meta, StoryObj } from '@storybook/react'
import { Button } from './button'
import { Popover, PopoverContent, PopoverTrigger } from './popover'

const meta: Meta<typeof Popover> = {
  title: 'UI Library/Popover',
  component: Popover,
}

export default meta
type Story = StoryObj<typeof Popover>

export const Default: Story = {
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="secondary-outline">Open popover</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Example">
        <p className="p-2 text-sm">A small panel next to its trigger.</p>
      </PopoverContent>
    </Popover>
  ),
}

export const Open: Story = {
  render: () => (
    <Popover defaultOpen>
      <PopoverTrigger asChild>
        <Button variant="secondary-outline">Open popover</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="Example">
        <p className="p-2 text-sm">A small panel next to its trigger.</p>
      </PopoverContent>
    </Popover>
  ),
}
