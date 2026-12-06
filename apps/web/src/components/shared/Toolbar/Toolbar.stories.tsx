import type { Meta, StoryObj } from '@storybook/react'
import { Filter, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Toolbar } from '.'

const meta = {
  title: 'Components/Shared/Toolbar',
  component: Toolbar,
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta<typeof Toolbar>

export default meta
type Story = StoryObj<typeof meta>

export const Default: Story = {
  args: {
    children: (
      <>
        <Button size="icon" variant="neutral-ghost" aria-label="Filter">
          <Filter />
        </Button>
        <span className="flex-1" />
        <Button>
          <Plus />
          Add item
        </Button>
      </>
    ),
  },
}

export const WithJustifyBetween: Story = {
  args: {
    className: 'justify-between',
    children: (
      <>
        <span className="font-bold text-lg">Page Title</span>
        <Button>
          <Plus />
          New
        </Button>
      </>
    ),
  },
}

/** Row 2 of a list header: no background and no line (a sort row). */
export const Row2: Story = {
  args: {
    variant: 'row2',
    children: <span className="text-sm">Sort by</span>,
  },
}
